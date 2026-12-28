"""JSON boundary for Studio. All provider calls and credentials stay in AMR."""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import director


def run(request):
    text = request['script'].strip()
    direction = request.get('direction', '').strip()
    scenes = request.get('locked')
    if not scenes:
        raise ValueError('Missing script timeline.')
    if 'answer' in request:
        plan = director.directed_plan(request['answer'], scenes, text)
        return dict(**plan, videos=[director.compile_video(plan, scene) for scene in plan['scenes']])
    roles = {}
    for scene in scenes:
        for line in scene['lines']:
            voice = line.pop('offscreen')
            for name in line.pop('actors'):
                role = roles.setdefault(name, dict(name=name, cues=[], voice_only=True))
                if line['speaker'] not in role['cues']:
                    role['cues'].append(line['speaker'])
                if not voice:
                    role['voice_only'] = False
    req = director.planner_input(text, direction, scenes, list(roles.values()))
    system, user = req['messages']
    return dict(model=req['model'], instructions=system['content'], text=user['content'])


if __name__ == '__main__':
    try:
        result = run(json.load(sys.stdin))
    except (ValueError, RuntimeError) as error:
        result = dict(error=str(error))
    print(json.dumps(result, ensure_ascii=False))
