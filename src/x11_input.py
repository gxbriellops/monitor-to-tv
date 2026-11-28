#!/usr/bin/env python3
"""Persistent X11 input helper using libX11 + libXtst (zero external deps)."""
import ctypes
import json
import sys

x11 = ctypes.CDLL("libX11.so.6")
xtst = ctypes.CDLL("libXtst.so.6")

x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XCloseDisplay.argtypes = [ctypes.c_void_p]
x11.XFlush.argtypes = [ctypes.c_void_p]
x11.XStringToKeysym.argtypes = [ctypes.c_char_p]
x11.XStringToKeysym.restype = ctypes.c_ulong
x11.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
x11.XKeysymToKeycode.restype = ctypes.c_uint

xtst.XTestFakeRelativeMotionEvent.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_ulong]
xtst.XTestFakeButtonEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
xtst.XTestFakeKeyEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]

KEY_MAP = {
    "ArrowUp": "Up",
    "ArrowDown": "Down",
    "ArrowLeft": "Left",
    "ArrowRight": "Right",
    "Enter": "Return",
    "Backspace": "BackSpace",
    "Escape": "Escape",
    "Tab": "Tab",
    " ": "space",
    "Control": "Control_L",
    "Alt": "Alt_L",
    "Shift": "Shift_L",
    "-": "minus",
    "=": "equal",
    "+": "plus",
}

SHIFT_CHARS = set('~!@#$%^&*()_+{}|:"<>?ABCDEFGHIJKLMNOPQRSTUVWXYZ')
CHAR_TO_KEYSYM = {
    " ": "space",
    "!": "exclam",
    '"': "quotedbl",
    "#": "numbersign",
    "$": "dollar",
    "%": "percent",
    "&": "ampersand",
    "'": "apostrophe",
    "(": "parenleft",
    ")": "parenright",
    "*": "asterisk",
    "+": "plus",
    ",": "comma",
    "-": "minus",
    ".": "period",
    "/": "slash",
    ":": "colon",
    ";": "semicolon",
    "<": "less",
    "=": "equal",
    ">": "greater",
    "?": "question",
    "@": "at",
    "[": "bracketleft",
    "\\": "backslash",
    "]": "bracketright",
    "^": "asciicircum",
    "_": "underscore",
    "`": "grave",
    "{": "braceleft",
    "|": "bar",
    "}": "braceright",
    "~": "asciitilde",
}


def keycode_for(dpy, name):
    mapped = KEY_MAP.get(name, name)
    ks = x11.XStringToKeysym(mapped.encode("utf-8"))
    if not ks:
        return 0
    return x11.XKeysymToKeycode(dpy, ks)


def press_key(dpy, key_spec):
    parts = key_spec.split("+") if "+" in key_spec and len(key_spec) > 1 else [key_spec]
    mods = [keycode_for(dpy, p) for p in parts[:-1]]
    main_kc = keycode_for(dpy, parts[-1])
    if not main_kc:
        return
    for m in mods:
        if m:
            xtst.XTestFakeKeyEvent(dpy, m, 1, 0)
    xtst.XTestFakeKeyEvent(dpy, main_kc, 1, 0)
    xtst.XTestFakeKeyEvent(dpy, main_kc, 0, 0)
    for m in reversed(mods):
        if m:
            xtst.XTestFakeKeyEvent(dpy, m, 0, 0)


def type_text(dpy, text):
    shift_kc = keycode_for(dpy, "Shift_L")
    for ch in text:
        ks_name = CHAR_TO_KEYSYM.get(ch, ch)
        kc = keycode_for(dpy, ks_name)
        if not kc:
            continue
        need_shift = ch in SHIFT_CHARS
        if need_shift and shift_kc:
            xtst.XTestFakeKeyEvent(dpy, shift_kc, 1, 0)
        xtst.XTestFakeKeyEvent(dpy, kc, 1, 0)
        xtst.XTestFakeKeyEvent(dpy, kc, 0, 0)
        if need_shift and shift_kc:
            xtst.XTestFakeKeyEvent(dpy, shift_kc, 0, 0)


def main():
    dpy = x11.XOpenDisplay(None)
    if not dpy:
        sys.stderr.write("Failed to open X11 display\n")
        sys.exit(1)

    try:
        for line in sys.stdin:
            line = line.strip()
            if not line:
                continue
            try:
                cmd = json.loads(line)
            except Exception:
                continue

            action = cmd.get("action")
            if action == "move":
                dx = int(round(cmd.get("dx", 0)))
                dy = int(round(cmd.get("dy", 0)))
                xtst.XTestFakeRelativeMotionEvent(dpy, dx, dy, 0)
            elif action == "click":
                btn = 3 if cmd.get("button") == "right" else 1
                count = int(cmd.get("clickCount", 1))
                for _ in range(count):
                    xtst.XTestFakeButtonEvent(dpy, btn, 1, 0)
                    xtst.XTestFakeButtonEvent(dpy, btn, 0, 0)
            elif action == "scroll":
                dy = float(cmd.get("dy", 0))
                if dy != 0:
                    btn = 5 if dy > 0 else 4
                    steps = max(1, min(8, int(abs(dy) / 30) or 1))
                    for _ in range(steps):
                        xtst.XTestFakeButtonEvent(dpy, btn, 1, 0)
                        xtst.XTestFakeButtonEvent(dpy, btn, 0, 0)
            elif action == "key":
                press_key(dpy, str(cmd.get("key", "")))
            elif action == "type":
                type_text(dpy, str(cmd.get("text", "")))

            x11.XFlush(dpy)
    finally:
        x11.XCloseDisplay(dpy)


if __name__ == "__main__":
    main()
