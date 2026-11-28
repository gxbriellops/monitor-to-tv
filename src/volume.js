import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

async function runPactl(args) {
  try {
    const { stdout } = await execFileAsync('pactl', args, { timeout: 2000 });
    return stdout;
  } catch {
    return null;
  }
}

export async function getVolumeState() {
  const [volOut, muteOut] = await Promise.all([
    runPactl(['get-sink-volume', '@DEFAULT_SINK@']),
    runPactl(['get-sink-mute', '@DEFAULT_SINK@'])
  ]);

  let volume = null;
  if (volOut) {
    const match = volOut.match(/(\d+)%/);
    if (match) volume = Number(match[1]);
  }

  let muted = false;
  if (muteOut) {
    muted = /yes/i.test(muteOut);
  }

  return { volume, muted };
}

export async function volumeUp(step = 5) {
  await runPactl(['set-sink-volume', '@DEFAULT_SINK@', `+${step}%`]);
  return getVolumeState();
}

export async function volumeDown(step = 5) {
  await runPactl(['set-sink-volume', '@DEFAULT_SINK@', `-${step}%`]);
  return getVolumeState();
}

export async function toggleMute() {
  await runPactl(['set-sink-mute', '@DEFAULT_SINK@', 'toggle']);
  return getVolumeState();
}
