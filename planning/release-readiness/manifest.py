"""只读检查两端安装文件。--write 仅在本目录生成清单，不产生 ZIP 或发布记录。"""
from base64 import b64decode
from collections import Counter
from hashlib import sha256
from pathlib import Path
import json
import runpy
import subprocess
import sys

HERE = Path(__file__).resolve().parent
PC = HERE.parents[1]
# 支持 GitHub 默认克隆目录和本机中文工作区。
MOBILE = 'GJ_B2B_Mobile' if PC.name == 'GJ_B2B_PC' else '国金B端设计skill（移动端）'
ROOTS = {'pc': PC, 'mobile': PC.parent/MOBILE}


def git(root, *args):
    return set(subprocess.check_output(['git', *args, '-z'], cwd=root).decode().split('\0')) - {''}


def inventory(platform, root):
    mobile = platform == 'mobile'
    script = 'scripts/build-release.py' if mobile else 'scripts/skill-files.py'
    tool = runpy.run_path(str(root/script))
    copy, guides, index = tool['package_plan']()
    paths = copy + list(guides)
    generated = {}
    if mobile:
        paths.append(tool['PACKAGE_JS'])
        generated = {tool['PACKAGE_JS']: 'generate-e2e-false', 'preview/_data/release.js': 'generate-release-metadata'}
    if len(paths) != len(set(p.casefold() for p in paths)):
        raise ValueError('压缩包内存在重名路径')
    tracked = git(root, 'ls-files')
    changed = git(root, 'diff', '--name-only', 'HEAD')
    others = git(root, 'ls-files', '--others', '--exclude-standard')
    required = {'SKILL.md', 'README.md','package.json', 'package-lock.json', 'scripts/check-update.sh',
                'scripts/ui-baseline.json','scripts/accept-ui.cjs','scripts/verify-page.'+('cjs' if mobile else 'mjs'),
                'scripts/lib/ui-constraints.cjs', *generated}
    # 两端打包入口仅在仓库执行，安装包不携带发布工具。
    if {'scripts/skill-files.py', 'scripts/build-release.py'}.intersection(paths):
        raise ValueError(f'{platform} 安装包包含仓库打包脚本')
    required.update(p.relative_to(PC).as_posix() for p in (PC/'scripts/ui-acceptance').glob('*') if p.is_file() and not p.name.endswith('.test.cjs'))
    manifest = json.loads((root/'scripts/ui-baseline.json').read_text())
    # The same canonical paths remain the unit of dependency tracking.
    merged = set(json.loads(subprocess.check_output(
        ['node', 'scripts/lib/general-icons.cjs', '--list'], cwd=root)))
    required.update({'scripts/lib/general-icons.cjs', 'scripts/lib/color-source.cjs', 'scripts/lib/fill-icon.cjs', 'assets/icons/iconfont/font/fill/GJB2B_general_fill.woff2', 'assets/icons/iconfont/font/iconfont-map.js', 'references/icons/manifest.json',
                     'assets/icons/icon-content.' + ('js' if mobile else 'json')})
    # 文件数只作清单统计，不作为通用发布阻断条件；平台上传兼容性另行核验。
    if any(n.startswith('scripts/tests/') or n.endswith('.test.cjs') for n in paths):
        raise ValueError('检查安装包是否包含开发测试文件')
    required.update({'preview/index.html','preview/pages.js','assets/icons/packed-media.js'})
    if mobile:
        required.update({'scripts/lib/figma-protocol.cjs','scripts/lib/layer-catalog.cjs',
                         'scripts/embed-icons.cjs','scripts/export-layers.cjs'})
    if 'scripts/lib/preview-shell.js' not in tracked | others:
        raise ValueError('缺少离线导航来源')
    installed = json.loads(guides['scripts/ui-baseline.json'])
    pages = json.loads(guides['preview/pages.js'].removeprefix(b'window.GJ_PAGES=').removesuffix(b';\n'))
    for rel,(digest,html) in pages.items():
        if rel not in tracked | others or sha256(html.encode()).hexdigest()!=digest:
            raise ValueError('合并预览路径或校验异常 '+rel)
        if installed['fingerprints'].get(rel,digest)!=digest:
            raise ValueError('预览与安装包依赖不一致 '+rel)
        if rel in manifest['fingerprints'] and sha256((root/rel).read_bytes()).hexdigest()!=manifest['fingerprints'][rel]:
            raise ValueError('打包前的预览来源有变化 '+rel)
        merged.add(rel)

    for field in set(manifest) - {'checksum', 'dependencyPages', 'fingerprints'}:
        if manifest[field] != installed[field]:
            raise ValueError('打包不应改动验收场景或结论 '+field)
    for field in ('dependencyPages', 'fingerprints'):
        for name, value in manifest[field].items():
            if name not in guides and (field=='dependencyPages' or name not in pages) and installed[field].get(name) != value:
                raise ValueError('打包改变了无关依赖 '+name)
    for name, data in guides.items():
        if not name.startswith('assets/icons/packed-'):
            continue
        entries = json.loads(data[data.index(b',')+1:data.rindex(b')')])
        for rel, (digest, encoded) in entries.items():
            original = (root/rel).read_bytes()
            if rel not in tracked | others or original != b64decode(encoded, validate=True) or sha256(original).hexdigest() != digest:
                raise ValueError('合并图标原文不一致 '+rel)
            if digest != manifest['fingerprints'].get(rel, digest):
                raise ValueError('合并图标与验收依据不一致 '+rel)
            merged.add(rel)
    manifest = installed
    required.add('scripts/lib/packed-preview.js')
    required.update({'scripts/lib/references.cjs','scripts/lib/reference_pack.py','references/guide-index.json'})
    for rel, (target, start, size, expected) in index.items():
        data = guides[target][start:start+size]
        if data != (root/rel).read_bytes() or expected != sha256(data).hexdigest():
            raise ValueError('合并原文不一致 '+rel)
        if rel in manifest['fingerprints'] and manifest['fingerprints'][rel] != expected:
            raise ValueError('合并依赖与基线不一致 '+rel)
        if rel in paths or rel not in tracked | others:
            raise ValueError('重复或未纳入来源 '+rel)
    required.update(set(manifest['fingerprints']) - merged - set(index))
    if merged.intersection(paths):
        raise ValueError('安装包重复携带独立图标')
    if missing := required - set(paths):
        raise ValueError(f'{platform} 缺失 {sorted(missing)}')
    package = json.loads((root/'package.json').read_text())
    lock = json.loads((root/'package-lock.json').read_text())
    if any((p['name'], p['version']) != (package['name'],package['version']) for p in [lock,lock['packages']['']]):
        raise ValueError('锁文件版本不一致')
    counts = Counter()
    rows = ['path\taction\tgitAtCheck\tsourceSHA256']
    for name in sorted(paths):
        p = root/name
        rel = Path(name)
        if (rel.is_absolute() or not p.resolve().is_relative_to(root) or p.is_symlink() or
                any(k.startswith('.') or k in ('dist','node_modules','planning','__pycache__','downloads','exports','_to_delete') for k in rel.parts)):
            raise ValueError('禁止打包 '+name)
        action = generated.get(name, 'copy')
        state = 'modified' if name in changed else 'tracked' if name in tracked else 'new' if name in others else 'ignored'
        if name in guides:
            if name.startswith('references/'):
                action = 'generate-reference'
            elif name.startswith('assets/icons/'):
                action = 'generate-icons'
            elif name=='preview/pages.js':
                action = 'generate-pages'
            elif name.startswith('preview/'):
                action = 'adapt-offline-preview'
            else:
                action = 'generate-dependency-hashes'
            if state == 'ignored' and not p.exists():
                state = 'generated'
        if state=='ignored':
            raise ValueError('文件被忽略 '+name)
        data = guides[name] if name in guides else p.read_bytes()
        if (str(Path.home())+'/').encode() in data:
            raise ValueError('含个人路径 '+name)
        digest = sha256(data).hexdigest()
        if name in manifest['fingerprints'] and (digest != manifest['fingerprints'][name] or name in generated):
            raise ValueError('随包依赖不一致 '+name)
        counts[action]+=1
        counts[state]+=1
        rows.append('\t'.join([name, action, state, digest if name not in generated else '-']))
    subprocess.run(['node','scripts/ui-acceptance/incremental.cjs','--check'],cwd=root,check=True,stdout=subprocess.DEVNULL)
    print(platform,package['version'],len(paths),dict(counts),'dependencies',len(manifest['fingerprints']))
    return '\n'.join(rows)+'\n'


if __name__=='__main__':
    if sys.argv[1:] not in ([],['--write']):
        raise SystemExit('python3 planning/release-readiness/manifest.py [--write]')
    subprocess.run(['node','scripts/sync-ui-acceptance.cjs',str(ROOTS['mobile']),'--check'],cwd=PC,check=True)
    if (PC/'scripts/lib/general-icons.cjs').read_bytes() != (ROOTS['mobile']/'scripts/lib/general-icons.cjs').read_bytes():
        raise ValueError('两端图标读取逻辑不一致')
    for script in ['lib/references.cjs','lib/reference_pack.py','lib/packed-preview.js','lib/preview-shell.js']:
        if (PC/'scripts'/script).read_bytes() != (ROOTS['mobile']/'scripts'/script).read_bytes():
            raise ValueError('两端规范读取逻辑不一致 '+script)
    plans={HERE/(k+'.tsv'):inventory(k,root) for k,root in ROOTS.items()}
    for dest, data in plans.items():
        if '--write' in sys.argv:
            dest.write_text(data,encoding='utf-8')
        elif dest.read_text(encoding='utf-8')!=data:
            raise SystemExit(dest.name+' 与当前来源或 Git 状态不一致，请核对后更新')
