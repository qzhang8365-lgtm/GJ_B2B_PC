"""PC 安装包文件清单。默认列出包内路径，--zip 写入指定的新 ZIP，不修改版本。"""
from pathlib import Path
import argparse, json, runpy, subprocess, zipfile

ROOT = Path(__file__).resolve().parents[1]
INCLUDE = ('SKILL.md', 'README.md', 'GLOSSARY.md', 'package.json', 'package-lock.json',
           'references', 'assets', 'preview', 'src', 'scripts')
SKIP = {'node_modules', '__pycache__', 'Thumbs.db'}


def sources():
    merged = set(json.loads(subprocess.check_output(
        ['node', str(ROOT/'scripts/lib/general-icons.cjs'), '--list'])))
    for item in INCLUDE:
        entry = ROOT / item
        if not entry.exists():
            raise FileNotFoundError(entry)
        for p in ([entry] if entry.is_file() else sorted(entry.rglob('*'))):
            rel = p.relative_to(ROOT)
            if any(k.startswith('.') or k in SKIP for k in rel.parts):
                continue
            if rel.parts[:2] == ('preview', 'downloads') or p.is_symlink() or not p.is_file():
                continue
            # Authoring tools and repository maintenance are not runtime dependencies.
            if rel.parts[:3] == ('assets','icons','iconfont') and (
                    rel.name == 'demo.html' or rel.name.endswith(('.otf','.selection.json','.icomoon.json'))):
                continue
            if rel.as_posix() in {'scripts/skill-files.py','scripts/sync-ui-acceptance.cjs',
                                  'scripts/migrate-semantic-colors.js'}:
                continue
            if rel.as_posix() not in merged:
                yield rel.as_posix()


def package_plan():
    plan = runpy.run_path(str(ROOT/'scripts/lib/reference_pack.py'))['plan']
    return plan(ROOT, sources(), False)


def files():
    copy, generated, _ = package_plan()
    yield from copy
    yield from generated


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--zip', type=Path)
    args = parser.parse_args()
    if not args.zip:
        print(*files(), sep='\n')
    else:
        pkg = json.loads((ROOT/'package.json').read_bytes())
        prefix = pkg['name']+'-v'+pkg['version']+'/'
        copy, generated, _ = package_plan()
        with zipfile.ZipFile(args.zip, 'x', zipfile.ZIP_DEFLATED) as archive:
            for rel in copy:
                archive.write(ROOT/rel, prefix+rel)
            for rel, data in generated.items():
                archive.writestr(prefix+rel, data)
