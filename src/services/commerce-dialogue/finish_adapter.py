"""Worker boundary for the unchanged commerce-dialogue template's finish.assemble."""

import importlib.util
import json
import math
from pathlib import Path
import re
import signal
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from drama_caption_sync import align_scene

# Python -I ignores both the job directory and PYTHONPATH.
spec = importlib.util.spec_from_file_location('commerce_finish', Path(__file__).with_name('finish.py'))
template = importlib.util.module_from_spec(spec)
spec.loader.exec_module(template)
_original_audio = template._scene_audio
_original_chunks = template._chunks


def _studio_audio(folder, index, scene, path, length, native, offset, cues, progress):
    first = len(cues)
    samples = _original_audio(folder, index, scene, path, length, native, offset, cues, progress)
    if native:
        cues[first:] = align_scene(cues[first:], samples, offset)
    return samples


def _protected_chunks(text, keywords):
    """Repair only cuts that split a literal offer or product name."""
    parts = _original_chunks(text)
    if len(parts) < 2:
        return parts
    joined = ''.join(parts)
    protected = set()
    for term in keywords:
        if term and template._units(term) <= 12.3:
            for match in re.finditer(re.escape(term), joined):
                protected.update(range(match.start() + 1, match.end()))
    for match in re.finditer(r'\d+(?:[.块]\d+)?(?:元购|块钱|分钱|元|克|斤|%|％)?', joined):
        protected.update(range(match.start() + 1, match.end()))
    start = 0
    for i in range(len(parts) - 1):
        cut = start + len(parts[i])
        if cut in protected:
            stop = cut + len(parts[i + 1])
            options = []
            for pos in range(start + 1, stop):
                if pos in protected:
                    continue
                left, right = joined[start:pos], joined[pos:stop]
                if max(template._units(left), template._units(right)) <= 12.3:
                    phrase_end = right[0] in template.PUNCT or left[-1] in template.PUNCT
                    options.append((not phrase_end, max(template._units(left), template._units(right)), abs(pos - cut), pos))
            if options:
                cut = min(options)[-1]
                parts[i], parts[i + 1] = joined[start:cut], joined[cut:stop]
        start = cut
    return [part.strip(' ，。、；：,.') for part in parts if part.strip(' ，。、；：,.')]


def _stop(*_):
    # Let subprocess.run terminate its child when the worker deadline expires.
    raise TimeoutError('Drama finishing deadline exceeded.')


def _run_media(tool, *args, cwd=None, data=None):
    """Only allow the template's local probing, PCM decoding and two-output encode."""
    if data is not None or tool not in ('ffprobe', 'ffmpeg'):
        raise ValueError('Unsupported template operation.')
    if tool == 'ffprobe':
        command = [tool, '-protocol_whitelist', 'file', *args]
        timeout = 15
    else:
        encode = '-filter_complex' in args
        timeout = 300 if encode else 30
        command = [tool]
        for i, arg in enumerate(args):
            if arg == '-i':
                command.extend(['-protocol_whitelist', 'file'])
            if i and args[i - 1] == '-filter_complex':
                for fonts in ('/app/fonts/noto', '/app/fonts'):
                    if Path(fonts).is_dir():
                        arg = arg.replace('ass=filename=captions.ass', 'ass=filename=captions.ass:fontsdir=' + fonts)
                        break
            command.append(arg)
        if not encode:
            command[1:1] = ['-nostdin', '-threads', '2']
            command[-1:-1] = ['-t', '16']
    result = subprocess.run(command, cwd=cwd, stdin=subprocess.DEVNULL, capture_output=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError(tool + ' failed. ' + result.stderr.decode(errors='replace').strip()[-650:])
    return result.stdout


def main():
    folder = Path.cwd()
    if any((folder / name).exists() for name in ('picture.json', 'captions.json', 'voices')):
        raise ValueError('Reviewed edits from a different take cannot be reused.')
    plan = json.loads((folder / 'finish.json').read_text(encoding='utf8'))
    scenes = plan['scenes']
    if not 1 <= len(scenes) <= 12:
        raise ValueError('Invalid clip count.')
    for scene in scenes:
        length = scene['duration']
        if not math.isfinite(length) or not 1 <= length <= 15:
            raise ValueError('Invalid clip duration.')
        for line in scene['lines']:
            # The original ASS writer escapes braces and backslashes. Remove
            # control characters that could otherwise break an event line.
            line['text'] = re.sub(r'[\x00-\x1f\x7f]', ' ', line['text'])
    plan['font'] = re.sub(r'[^\w .-]', '', plan.get('font') or '')[:100].strip() or 'Noto Sans CJK SC'
    template._run = _run_media
    template._scene_audio = _studio_audio
    template._chunks = lambda text: _protected_chunks(text, plan.get('keywords', []))
    film = template.assemble(folder, plan, progress=lambda _: None)
    film.replace(folder / 'final.mp4')


if __name__ == '__main__':
    signal.signal(signal.SIGTERM, _stop)
    main()
