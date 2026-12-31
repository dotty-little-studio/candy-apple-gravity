import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const read = file => fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
const pkg = JSON.parse(read('package.json'))
const lock = JSON.parse(read('package-lock.json'))
assert.equal(pkg.private, true, 'The studio build must stay private on npm')
const notices = {
  'three': ['MIT', 'three.txt'],
  '@dimforge/rapier3d-compat': ['Apache-2.0', 'rapier.txt'],
  'mediabunny': ['MPL-2.0', 'mediabunny.txt']
}
const credits = read('licenses/README.md')
assert.deepEqual(Object.keys(pkg.dependencies).sort(), Object.keys(notices).sort())
for (const [name, [license, notice]] of Object.entries(notices)) {
  const dir = 'node_modules/' + name
  const installed = JSON.parse(read(dir + '/package.json'))
  assert.equal(installed.version, pkg.dependencies[name], name)
  assert.equal(lock.packages[dir].version, installed.version, name)
  assert.equal(installed.license, license, name)
  assert.equal(read('licenses/' + notice).trim(), read(dir + '/LICENSE').trim(), notice)
  assert(credits.split('\n').some(row => row.includes(installed.version) && row.includes('(' + notice + ')')),
    'Review the version and notice for ' + name)
}

const docs = ['.', 'process', 'licenses'].flatMap(dir =>
  fs.readdirSync(dir).filter(name => name.endsWith('.md')).map(name => path.join(dir, name)))
let links = 0
for (const file of docs) {
  for (const [, url] of read(file).matchAll(/\[[^\]\n]*\]\(([^)\s]+)\)/gu)) {
    if (/^https:\/\//.test(url)) continue
    const [target, fragment] = decodeURIComponent(url).split('#')
    const dest = target ? path.resolve(path.dirname(file), target) : path.resolve(file)
    const relative = path.relative(process.cwd(), dest)
    const description = file + ' → ' + url
    assert(!relative.startsWith('..') && !path.isAbsolute(relative), description)
    assert(fs.statSync(dest, {throwIfNoEntry: false})?.isFile(), description)
    if (fragment) {
      const headings = [...read(dest).matchAll(/^#+ +(.+)$/gm)].map(([, title]) =>
        title.trim().toLowerCase().replaceAll(' ', '-'))
      assert(headings.includes(fragment), description)
    }
    links++
  }
}

for (const file of ['index.html', 'media/demo.mp4']) {
  assert(fs.readFileSync(file).equals(fs.readFileSync('dist/' + file)), 'Staged copy differs for ' + file)
}
console.log('Verified', docs.length, 'documents,', links, 'local links, runtime notices and build outputs')
