const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = fs.readFileSync('JLPT_Reading_Quest.html', 'utf8');
const start = html.indexOf('const lessons=[');
const end = html.indexOf('let state=JSON.parse', start);
assert(start >= 0 && end > start, 'Could not find lesson data');
const context = { window: {} };
vm.runInNewContext(html.slice(start, end) + '\nthis.course={lessons,bank,lessonMaterials,particleLessons,EXTRA_MATERIALS};', context);
const { lessons, bank, lessonMaterials } = context.course;
assert.equal(lessons.length, 47, 'Lesson indexes must remain stable');
for (let id = 0; id < lessons.length; id++) {
  const questions = bank[id];
  assert.equal(questions.length, 20, `Lesson ${id} must have 20 questions`);
  questions.forEach((q, index) => {
    assert.equal(q.length, 4, `Lesson ${id}, question ${index}: malformed`);
    assert.equal(q[1].length, 4, `Lesson ${id}, question ${index}: four choices needed`);
    assert.equal(new Set(q[1].map(String)).size, 4, `Lesson ${id}, question ${index}: duplicate choices`);
    assert(Number.isInteger(q[2]) && q[2] >= 0 && q[2] < 4, `Lesson ${id}, question ${index}: invalid answer`);
    assert(q[0] && q[3], `Lesson ${id}, question ${index}: missing prompt or feedback`);
  });
}
assert.equal(lessonMaterials[5].h1, 'Start with this and that');
for(const ending of ['です。','じゃありません。','ですか。']){
  assert(lessonMaterials[4].examples.filter(e=>e[0].endsWith(ending)).length>=3, `Polite sentence lesson lacks ${ending}`);
}
for(const form of ['行（い）きます。','行（い）く。','行（い）きません。','行（い）かない。']){
  assert(lessonMaterials[15].examples.some(e=>e[0].endsWith(form)), `Register lesson lacks ${form}`);
}
const audioStart=html.indexOf('var SPEECH_OVERRIDES='),audioEnd=html.indexOf('function tileGloss(',audioStart);
vm.runInNewContext(html.slice(audioStart,audioEnd)+'\nthis.audio={spokenText,speechId};',context);
const manifest=JSON.parse(fs.readFileSync('audio/manifest.json','utf8')).files;
let audioCount=0;
for(let id=0;id<lessons.length;id++){
  const material=context.course.EXTRA_MATERIALS[id]||(id<24?lessonMaterials[id]:id<40?context.course.particleLessons[id-24]:null);
  for(const example of material?.examples||[]){
    const audioId=context.audio.speechId(context.audio.spokenText(example[0]));
    assert.equal(manifest[audioId],'mp3',`Lesson ${id} lacks MP3 audio for ${example[0]}`);
    assert(fs.existsSync(`audio/${audioId}.mp3`),`Lesson ${id} has a broken audio file for ${example[0]}`);
    audioCount++;
  }
}
assert(html.includes('if(!lessonReady[current]||qIndex<total||total!==bank[current]?.length)return;'), 'Reading-only completion is blocked');
assert(!html.includes('id="markReading"'), 'Old completion shortcut remains');
assert(html.includes('state.mistakeHistory[key]'), 'Mistake history is missing');
const finishStart = html.indexOf('function finish(points,total){');
const finishEnd = html.indexOf('function closeModal()', finishStart);
assert(finishStart >= 0 && finishEnd > finishStart);
const gate = {
  state: { done: [], xp: 0, day: '', streak: 0 },
  current: 0, qIndex: 20, lessonReady: {}, bank,
  lessons, nextLessonAfter: () => null,
  save: () => {}, resetLessonScroll: () => {}, render: () => {}, closeModal: () => {},
  document: { querySelector: () => ({ innerHTML: '', onclick: null }) },
};
vm.runInNewContext(html.slice(finishStart, finishEnd) + '\nthis.complete=finish;', gate);
gate.complete(15, 20);
assert.equal(gate.state.done.length, 0, 'Reading alone unlocked the next lesson');
gate.lessonReady[0] = true;
gate.qIndex = 19;
gate.complete(15, 20);
assert.equal(gate.state.done.length, 0, 'Partial practice unlocked the next lesson');
gate.qIndex = 20;
gate.complete(15, 20);
assert.equal(gate.state.done[0], 0, 'Completed practice did not unlock the next lesson');
assert.equal(gate.state.practiceScores[0].last, 15);
const oldXp = gate.state.xp;
gate.complete(17, 20);
assert.equal(gate.state.xp, oldXp, 'Replay incorrectly awarded completion XP');
assert.equal(gate.state.practiceScores[0].best, 17);
assert.equal(gate.state.practiceScores[0].attempts, 2);

const missedStart = html.indexOf('window.trackMissed=function');
const missedEnd = html.indexOf('var review=null;', missedStart);
assert(missedStart >= 0 && missedEnd > missedStart);
const mistakes = { state: { missed: [] }, window: {}, ensure() {}, save() {} };
vm.runInNewContext(html.slice(missedStart, missedEnd), mistakes);
mistakes.window.trackMissed(0, 3, false, 'wrong choice');
assert.equal(mistakes.state.missed[0], '0:3');
assert.equal(mistakes.state.mistakeHistory['0:3'].lastChoice, 'wrong choice');
mistakes.window.trackMissed(0, 3, true);
assert.equal(mistakes.state.missed.length, 0);
assert.equal(mistakes.state.mistakeHistory['0:3'].count, 1, 'Mistake history should survive review');
console.log(`Checked ${lessons.length} lessons, ${lessons.length * 20} practice questions, and ${audioCount} examples with audio.`);
