import { isSingleFormYear } from '../../utils/examType';
import { subjectLabels } from '../../utils/gradingDraft';
import { analyticsId } from '../../utils/analyticsId';
import { examDuration, examPaper, examQuery, examYearLabel, examYears, writeExamSession } from '../../utils/examMode';
import markup from './examMarkup.html?raw';
import css from './examMode.css?raw';
import verbalSheet from './p1.png';
import reasoningSheet from './p2.png';
// The OMR is mounted in an isolated surface so the paper geometry and fullscreen
// styles do not affect the rest of the application.
export function mountExam(host, options, existing) {
  const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = css;
  const template = document.createElement('template');
  template.innerHTML = markup;
  root.replaceChildren(style, template.content);
  root.getElementById('p1').src = verbalSheet;
  root.getElementById('p2').src = reasoningSheet;
  const listeners = new AbortController();
  const listen = (target, event, handler) => target.addEventListener(event, handler, { signal: listeners.signal });
  const $ = id => root.getElementById(id);
  const year = $('year');
  const subject = $('subject');
  const formType = $('formType');
  const delta = $('delta');
  const stage = $('stage');
  const sheet = $('sheet');
  for (const y of examYears)
    year.add(new Option(examYearLabel(y), y));
  const svg = $('clock');
  let dial = '<circle r="122" fill="white" stroke="#1b2838" stroke-width="6"/>';
  for (let i = 0; i < 60; i++) {
    dial += '<path transform="rotate(' + i * 6 + ')" d="M0 -114 V' + (i % 5 ? -109 : -103) + '" stroke="#182638" stroke-width="' + (i % 5 ? 1.2 : 3) + '"/>';
    if (i % 5 === 0)
      dial += '<text x="' + 88 * Math.sin(i * Math.PI / 30) + '" y="' + (-88 * Math.cos(i * Math.PI / 30) + 7) + '" text-anchor="middle" style="font:600 21px Arial;fill:#182638">' + (i / 5 || 12) + '</text>';
  }
  svg.innerHTML = dial + '<g stroke="#152334" stroke-linecap="round"><path id="hh" stroke-width="7" d="M0 10V-56"/><path id="mm" stroke-width="4" d="M0 13V-91"/><path id="ss" stroke="#ce4337" stroke-width="1.7" d="M0 20V-106"/></g><circle r="5" fill="#ce4337"/>';
  const pad = n => String(n).padStart(2, '0');
  const hm = minutes => {
    const minuteOfDay = (minutes + 1440) % 1440;
    return pad(Math.floor(minuteOfDay / 60)) + ':' + pad(minuteOfDay % 60);
  };
  const hms = seconds => examDuration(seconds * 1000);
  let phase = 'idle';
  let mode = 0;
  let digitalMode = 1;
  let total = 0;
  let limit = 0;
  let origin = 0;
  let elapsed = 0;
  let started = 0;
  let monotonic = 0;
  let marks = {};
  let ticker;
  let alerts = [];
  let flashTimeout;
  let run = 0;
  let paperView = 'full';
  let lastQuestion = 1;
  let single;
  let label;
  let stroke = null;
  let paths = [];
  let idDigits = Array(7).fill('');
  let activePopup = null;
  let wasPortrait = false;
  let toastTimeout;
  let entranceTimeout;
  let disposed = false;
  let lockedOrientation = false;
  let attemptId = '';
  let completedAt = null;
  let endedByTimeout = false;
  let pending = existing;
  function selection() {
    return { year: year.value, subject: subject.value, examType: formType.value };
  }
  function setEntry(fromPast) {
    options.fromPast = fromPast;
    $('changeExam').hidden = !fromPast;
    $('year').parentElement.hidden = $('subject').parentElement.hidden = fromPast;
    $('year').closest('.fields').classList.toggle('readonly-selection', fromPast);
    $('returnLink').textContent = fromPast ? '‹ 기출문제' : '‹ 메인 화면';
    $('returnLink').href = fromPast ? '/past-exams?' + examQuery(selection()) : '/';
  }
  function navigateLink(event) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    options.onLeave(event.currentTarget.getAttribute('href'));
  }
  $('returnLink').onclick = $('changeExam').onclick = navigateLink;
  function draw() {
    const t = origin * 60 + Math.floor(elapsed / 1000);
    svg.style.display = mode ? 'none' : 'block';
    $('digital').hidden = !mode;
    if (!mode) {
      for (const [id, scale] of [['hh', 120], ['mm', 10], ['ss', 1 / 6]])
        $(id).setAttribute('transform', 'rotate(' + t / scale + ')');
      svg.setAttribute('aria-label', '시험 시각 ' + hms(t));
    }
    else
      $('digital').value = hms(mode === 1 ? Math.ceil((limit - elapsed) / 1000) : Math.floor(elapsed / 1000));
  }
  function changeTimeMode(next) {
    mode = next;
    syncTimeMode();
    update();
    draw();
    saveExam();
  }
  $('analogMode').onclick = () => changeTimeMode(0);
  $('electronicMode').onclick = () => changeTimeMode(digitalMode);
  for (const [id, value] of [['remainingMode', 1], ['elapsedMode', 2]]) {
    $(id).onclick = () => { digitalMode = value; changeTimeMode(value); };
  }
  function syncTimeMode() {
    $('analogMode').setAttribute('aria-pressed', String(mode === 0));
    $('electronicMode').setAttribute('aria-pressed', String(mode !== 0));
    $('digitalMode').hidden = mode === 0;
    $('remainingMode').setAttribute('aria-pressed', String(digitalMode === 1));
    $('elapsedMode').setAttribute('aria-pressed', String(digitalMode === 2));
    $('digital').setAttribute('aria-label', digitalMode === 1 ? '남은 시간' : '지난 시간');
  }
  function configure(rebuild) {
    single = isSingleFormYear(year.value);
    if (rebuild) {
      delta.value = '0';
      const keep = formType.value;
      formType.replaceChildren(new Option('홀수형', 'odd'));
      if (!single)
        formType.add(new Option('짝수형', 'even'));
      if (keep === 'even' && !single)
        formType.value = keep;
    }
    $('formField').hidden = single || options.fromPast;
    const paper = examPaper(selection());
    const base = paper?.minutes ?? 70;
    const end = paper?.end ?? 610;
    total = paper?.total ?? 0;
    delta.min = String(1 - base);
    delta.max = String(240 - base);
    const valid = delta.checkValidity();
    const min = base + (valid ? delta.valueAsNumber : 0);
    origin = end - min;
    limit = min * 60000;
    elapsed = 0;
    const typeLabel = single ? '' : ' · ' + formType.selectedOptions[0].text;
    label = examYearLabel(year.value) + ' · ' + subject.selectedOptions[0].text + typeLabel;
    sheet.setAttribute('aria-label', label + ' 답안지');
    $('selectionLabel').textContent = label;
    $('info').textContent = valid
      ? total + '문항 · 기본 ' + base + '분 → 설정 ' + min + '분'
      : '조정 후 1~240분이 되도록 정수로 입력하세요.';
    $('info').hidden = !paper;
    $('caption').textContent = valid && paper ? hm(origin) + ' → ' + hm(end) + ' 종료' : '시간 설정을 확인하세요';
    $('examPdf').hidden = !paper;
    $('examPdf').href = paper?.document.url ?? '#';
    $('setupError').hidden = Boolean(paper) && !options.invalid;
    $('changeExam').href = '/past-exams?' + examQuery(selection());
    setEntry(options.fromPast);
    for (const [id, m] of [['ten', 10], ['five', 5]]) {
      $(id).disabled = !valid || min <= m;
      $(id).parentElement.style.opacity = $(id).disabled ? '.42' : '1';
    }
    $('prepare').disabled = !valid || !paper || options.invalid;
    draw();
  }
  year.onchange = subject.onchange = formType.onchange = event => {
    if (!options.fromPast) options.invalid = false;
    configure(event.target !== formType);
  };
  delta.oninput = () => configure(false);
  for (const id of ['minus', 'plus'])
    $(id).onclick = () => { if (id === 'minus')
      delta.stepDown();
    else
      delta.stepUp(); configure(false); };
  // Centers measured on the two 4205 × 2975 PDF renders, expressed in 841 × 595 pt.
  const layout30 = {
    x: [[322.2, 340.8, 359.4, 378, 396.4], [452.6, 471.2, 489.8, 508.4, 526.8], [582, 600.4, 619, 637.6, 656.2]],
    y: [85.2, 123, 160.8, 198.4, 236.2, 274, 311.8, 349.4, 387.2, 425]
  };
  const layout40 = {
    x: [[322.2, 340.8, 359.4, 378, 396.4], [453, 471.6, 490, 508.6, 527.2], [582, 600.6, 619.2, 637.8, 656.2]],
    y: [75.4, 100.8, 126, 151.4, 176.8, 202.2, 227.6, 252.8, 278.2, 303.6, 328.8, 354.2, 379.6, 405, 430.2]
  };
  function zone(x, y, w, h) {
    return 'left:' + x * 100 / 841 + '%;top:' + y * 100 / 595 + '%;width:' + w * 100 / 841 + '%;height:' + h * 100 / 595 + '%';
  }
  function bubble(attrs, label, rect) {
    return '<button ' + attrs + ' aria-label="' + label + '" aria-pressed="false" style="' + rect + '"></button>';
  }
  function makePaper() {
    sheet.dataset.subject = subject.value;
    sheet.dataset.layout = String(total);
    sheet.classList.toggle('single', single);
    $('types').hidden = single;
    $('suffix').textContent = year.value === '09예비' ? '09' : year.value.slice(-2);
    const { x, y } = total === 30 ? layout30 : layout40;
    let html = '';
    for (let i = 0; i < total; i++) {
      const col = Math.floor(i / y.length), row = i % y.length;
      for (let j = 0; j < 5; j++) {
        html += bubble('data-q="' + (i + 1) + '" data-a="' + (j + 1) + '"', (i + 1) + '번 ' + (j + 1) + '번 선지', zone(x[col][j], y[row], 18.35, total === 30 ? 37.5 : 25.1));
      }
    }
    $('cols').innerHTML = html;
    for (const [q, a] of Object.entries(marks)) {
      $('cols').querySelector('[data-q="' + q + '"][data-a="' + a + '"]').setAttribute('aria-pressed', 'true');
    }
    const xs = [40.1, 58.7, 76.9, 95.3, 113.7, 132.1, 150.3], ys = [208.7, 233.9, 258.5, 283.3, 308.1, 332.7, 357.5, 382.1, 407.1, 431.9];
    $('digits').innerHTML = ys.map((cy, v) => xs.map((cx, i) => bubble('data-index="' + i + '" data-value="' + v + '"', '수험번호 ' + (i + 1) + '번째 자리 ' + v, zone(cx, cy, 18.1, 24.5))).join('')).join('');
    $('types').textContent = '';
    if (!single) {
      const even = formType.value === 'even';
      $('types').setAttribute('aria-label', '설정 문형 ' + (even ? '짝수형' : '홀수형') + ' · 자동 표기');
      const mark = document.createElement('span');
      mark.className = 'formMark selected';
      mark.style.cssText = zone(182.9, even ? 251.9 : 205.5, 30, 32);
      $('types').append(mark);
    }
  }
  function refreshId() {
    $('number').value = idDigits.join('').trimEnd();
    for (const b of $('digits').children)
      b.setAttribute('aria-pressed', String(b.dataset.value === idDigits[b.dataset.index]));
  }
  $('number').oninput = e => {
    if (!canWrite())
      return;
    const caret = e.target.selectionStart;
    const text = e.target.value.replace(/[^0-9 ]/g, '').slice(0, 7);
    idDigits = text.padEnd(7, ' ').split('');
    refreshId();
    e.target.setSelectionRange(caret, caret);
  };
  $('digits').onclick = e => {
    const b = e.target.closest('button');
    if (!b || !canWrite())
      return;
    const i = b.dataset.index, v = b.dataset.value;
    idDigits[i] = idDigits[i] === v ? ' ' : v;
    refreshId();
  };
  $('cols').onclick = e => {
    const b = e.target.closest('button');
    if (!b || !canWrite('answer'))
      return;
    const { q, a } = b.dataset;
    lastQuestion = Number(q);
    const prev = marks[q];
    if (prev)
      $('cols').querySelector('[data-q="' + q + '"][data-a="' + prev + '"]').setAttribute('aria-pressed', 'false');
    if (prev === a)
      delete marks[q];
    else {
      marks[q] = a;
      b.setAttribute('aria-pressed', 'true');
    }
    saveExam();
  };
  function ink() {
    for (const el of [$('ink'), $('pad')])
      el.innerHTML = paths.map(d => '<path d="' + d + '" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>').join('');
  }
  function point(el, e) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(el.getScreenCTM().inverse());
    return Math.round(p.x) + ' ' + Math.round(p.y);
  }
  for (const el of [$('ink'), $('pad')]) {
    el.onpointerdown = e => {
      if (!e.isPrimary || !canWrite() || stroke)
        return;
      el.setPointerCapture(e.pointerId);
      stroke = e.pointerId;
      const xy = point(el, e);
      paths.push('M' + xy + ' L' + xy);
      ink();
    };
    el.onpointermove = e => {
      if (stroke !== e.pointerId || !canWrite())
        return;
      paths[paths.length - 1] += ' L' + point(el, e);
      ink();
    };
    el.onlostpointercapture = el.onpointercancel = el.onpointerup = e => { if (stroke === e.pointerId)
      stroke = null; };
  }
  function popup(id) {
    stroke = null;
    clearInputToast();
    if (activePopup)
      $(activePopup).hidden = true;
    activePopup = id;
    $('mount').inert = $('rail').inert = !!id;
    if (id) {
      $(id).hidden = false;
      $(id === 'signature' ? 'complete' : 'back').focus();
    }
  }
  $('enlarge').onclick = () => { if (canWrite())
    popup('signature'); };
  $('clear').onclick = () => { if (canWrite()) {
    paths = [];
    stroke = null;
    ink();
  } };
  $('undo').onclick = () => { if (canWrite()) {
    paths.pop();
    stroke = null;
    ink();
  } };
  $('complete').onclick = $('back').onclick = () => popup(null);
  listen(root, 'keydown', e => { if (e.key === 'Escape' && activePopup)
    popup(null); });
  function forget() {
    $('person').value = $('number').value = '';
    idDigits = Array(7).fill(' ');
    $('types').replaceChildren();
    paths = [];
    stroke = null;
    ink();
    $('digits').replaceChildren();
  }
  const paperClip = { left: 282, top: 27, width: 387, height: 423 };
  const mount = $('mount'), paperViewport = $('paperViewport');
  function fit() {
    if (stage.hidden)
      return;
    const portrait = window.innerHeight > window.innerWidth;
    stage.classList.toggle('turn', portrait);
    const fitWidth = Math.floor(Math.min(mount.clientWidth, mount.clientHeight * 841 / 595));
    const clip = paperView === 'answers' ? paperClip : { left: 0, top: 0, width: 841, height: 595 };
    let scale = fitWidth / 841;
    if (paperView === 'zoom')
      scale = Math.max(2030, fitWidth * 1.6) / 841;
    if (paperView === 'answers')
      scale = Math.max(mount.clientWidth / clip.width, 24 / 18.35);
    paperViewport.dataset.view = paperView;
    paperViewport.style.width = clip.width * scale + 'px';
    paperViewport.style.height = clip.height * scale + 'px';
    sheet.style.setProperty('--w', 841 * scale + 'px');
    sheet.style.setProperty('--paper-x', -clip.left * scale + 'px');
    sheet.style.setProperty('--paper-y', -clip.top * scale + 'px');
    $('zoom').textContent = paperView === 'zoom' ? '전체 보기' : '답안지 확대';
    $('answerView').setAttribute('aria-pressed', String(paperView === 'answers'));
    $('expand').textContent = document.fullscreenElement ? '전체화면 해제' : '전체화면';
  }
  function answerCenter(button) {
    return {
      x: paperViewport.offsetLeft + sheet.offsetLeft + button.offsetLeft,
      y: paperViewport.offsetTop + sheet.offsetTop + button.offsetTop
    };
  }
  function visibleQuestion() {
    if (paperView === 'full')
      return lastQuestion;
    const middleX = mount.scrollLeft + mount.clientWidth / 2, middleY = mount.scrollTop + mount.clientHeight / 2;
    let nearest = lastQuestion, distance = Infinity;
    for (const button of $('cols').children) {
      const { x, y } = answerCenter(button);
      if (x < mount.scrollLeft || x > mount.scrollLeft + mount.clientWidth ||
        y < mount.scrollTop || y > mount.scrollTop + mount.clientHeight)
        continue;
      if (Number(button.dataset.q) === lastQuestion)
        return lastQuestion;
      const score = Math.hypot(x - middleX, y - middleY);
      if (score < distance) {
        distance = score;
        nearest = Number(button.dataset.q);
      }
    }
    return nearest;
  }
  function centerQuestion() {
    const button = $('cols').querySelector('[data-q="' + lastQuestion + '"][data-a="3"]');
    if (!button)
      return;
    const { x, y } = answerCenter(button);
    mount.scrollTo(x - mount.clientWidth / 2, y - mount.clientHeight / 2);
  }
  function changePaperView(next) {
    lastQuestion = visibleQuestion();
    paperView = next;
    fit();
    centerQuestion();
    saveExam();
  }
  $('zoom').onclick = () => changePaperView(paperView === 'zoom' ? 'full' : 'zoom');
  $('answerView').onclick = () => changePaperView(paperView === 'answers' ? 'full' : 'answers');
  listen(window, 'resize', fit);
  listen(document, 'fullscreenchange', fit);
  const resizeObserver = new ResizeObserver(fit);
  resizeObserver.observe(mount);
  async function fullscreen() {
    const token = run;
    try {
      if (!document.fullscreenElement && host.requestFullscreen)
        await host.requestFullscreen();
      if (disposed || stage.hidden || token !== run) {
        if (document.fullscreenElement === host)
          await document.exitFullscreen();
        return;
      }
      if (wasPortrait && screen.orientation?.lock) {
        await screen.orientation.lock('landscape');
        lockedOrientation = true;
        if (disposed || stage.hidden)
          exitFullscreen();
      }
    }
    catch { /* CSS keeps the sheet landscape even if the browser refuses. */ }
    if (!disposed)
      fit();
  }
  $('expand').onclick = async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      }
      catch { }
    }
    else
      await fullscreen();
    if (!document.fullscreenElement && !stage.hidden && !document.fullscreenEnabled)
      $('expand').hidden = true;
  };
  function flash(m) {
    clearTimeout(flashTimeout);
    $('flashText').textContent = '종료 ' + m + '분 전';
    $('flash').hidden = false;
    flashTimeout = setTimeout(() => $('flash').hidden = true, 2800);
  }
  let paintedSecond = -1;
  function update() {
    if (phase !== 'running')
      return;
    elapsed = Math.min(limit, Math.max(elapsed, Date.now() - started, performance.now() - monotonic));
    const left = limit - elapsed;
    if (paintedSecond !== Math.floor(elapsed / 1000)) {
      draw();
      paintedSecond = Math.floor(elapsed / 1000);
    }
    if (left <= 0) {
      finish(true);
      return;
    }
    if (document.hidden)
      return;
    const due = alerts.filter(m => left <= m * 60000);
    if (due.length) {
      alerts = alerts.filter(m => left > m * 60000);
      const nearest = Math.min(...due);
      if (nearest * 60000 - left < 4000)
        flash(nearest);
      saveExam();
    }
  }
  function clearInputToast() {
    clearTimeout(toastTimeout);
    $('inputToast').textContent = '';
  }
  function canWrite(kind = 'identity') {
    update();
    if (phase === 'idle' || phase === 'result' || disposed)
      return false;
    if (phase === 'running' || (phase === 'ready' && kind === 'identity'))
      return true;
    clearTimeout(toastTimeout);
    $('inputToast').textContent = phase === 'ready'
      ? '답안을 입력하려면 먼저 ‘시험 시작’을 눌러 주세요.'
      : '답안을 입력하려면 일시정지를 해제해 주세요.';
    toastTimeout = setTimeout(clearInputToast, 2400);
    return false;
  }
  for (const field of [$('person'), $('number')]) {
    field.onclick = () => canWrite();
    field.onkeydown = e => { if (phase === 'paused' && (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete'))
      canWrite(); };
  }
  function setPhase(next) {
    phase = next;
    const ready = phase === 'ready', paused = phase === 'paused';
    stroke = null;
    clearInputToast();
    clearInterval(ticker);
    clearTimeout(flashTimeout);
    $('flash').hidden = true;
    $('person').readOnly = $('number').readOnly = paused;
    $('start').hidden = $('settings').hidden = !ready;
    $('pause').hidden = $('finish').hidden = ready;
    $('leave').hidden = ready;
    $('answerView').hidden = ready;
    $('pause').classList.toggle('resume', paused);
    $('pause').textContent = paused ? '일시정지 해제' : '일시정지';
    $('caption').textContent = ready ? '시험 시작 전' : hm(origin + limit / 60000) + ' 종료';
    if (phase === 'running') {
      // Start and resume from the displayed time, excluding preparation and pauses.
      started = Date.now() - elapsed;
      monotonic = performance.now() - elapsed;
      ticker = setInterval(update, 150);
    }
  }
  $('start').onclick = () => {
    if (phase !== 'ready' || activePopup)
      return;
    setPhase('running');
    saveExam();
  };
  $('pause').onclick = () => {
    update();
    if (phase === 'running')
      setPhase('paused');
    else if (phase === 'paused')
      setPhase('running');
    saveExam();
  };
  listen(document, 'visibilitychange', update);
  listen(window, 'pageshow', update);
  listen(window, 'pagehide', () => { if (phase !== 'idle')
    saveExam(); });
  function openSheet() {
    run++;
    wasPortrait = window.innerHeight > window.innerWidth;
    $('home').hidden = true;
    document.body.classList.add('exam-in-progress');
    $('rail').prepend($('instrument'));
    $('expand').hidden = !document.fullscreenEnabled;
    forget();
    makePaper();
    stage.hidden = false;
    fit();
    centerQuestion();
  }
  $('setup').onsubmit = e => {
    e.preventDefault();
    if (phase !== 'idle' || $('prepare').disabled)
      return;
    if (pending && pending.phase !== 'result' && !window.confirm('진행 중인 시험을 지우고 새 시험을 준비할까요?'))
      return;
    pending = null;
    $('pending').hidden = true;
    attemptId = analyticsId();
    completedAt = null;
    endedByTimeout = false;
    configure(false);
    setPhase('ready');
    marks = {};
    paperView = 'full';
    lastQuestion = 1;
    alerts = [10, 5].filter(m => limit > m * 60000 && $(m === 10 ? 'ten' : 'five').checked);
    openSheet();
    saveExam();
    stage.classList.add('enter');
    entranceTimeout = setTimeout(() => stage.classList.remove('enter'), 470);
    fullscreen();
  };
  $('settings').onclick = () => {
    if (phase !== 'ready' || activePopup)
      return;
    closeSheet();
    writeExamSession(null);
    configure(false);
    $('prepare').focus();
  };
  $('finish').onclick = () => {
    update();
    if (phase !== 'running' && phase !== 'paused')
      return;
    const paused = phase === 'paused';
    $('detail').textContent = '미응답 ' + (total - Object.keys(marks).length) + '문항입니다. ' + (paused ? '시험은 일시정지 상태입니다.' : '확인하는 동안에도 시간은 흐릅니다.');
    $('back').textContent = paused ? '돌아가기' : '계속 풀기';
    popup('confirmEnd');
  };
  $('end').onclick = () => { update(); finish(false); };
  $('leave').onclick = () => {
    update();
    if (phase !== 'running' && phase !== 'paused')
      return;
    const message = phase === 'paused' ? '시험이 일시정지된 채로 나갈까요?' : '나가도 시험 시간은 계속 흐릅니다. 나갈까요?';
    if (window.confirm(message)) {
      saveExam();
      options.onLeave($('returnLink').getAttribute('href'));
    }
  };
  function exitFullscreen() {
    if (lockedOrientation) {
      lockedOrientation = false;
      try {
        screen.orientation.unlock?.();
      } catch {
        // The browser may have released the orientation with fullscreen.
      }
    }
    if (document.fullscreenElement === host)
      document.exitFullscreen().catch(() => { });
  }
  function closeSheet(next = 'idle') {
    setPhase(next);
    popup(null);
    forget();
    stage.hidden = true;
    stage.classList.remove('enter');
    document.body.classList.remove('exam-in-progress');
    exitFullscreen();
    $('preview').append($('instrument'));
    $('home').hidden = false;
  }
  function finish(expired) {
    if (phase !== 'running' && phase !== 'paused')
      return;
    completedAt ??= expired ? Math.min(Date.now(), started + limit) : Date.now();
    endedByTimeout = expired;
    closeSheet('result');
    const session = snapshot();
    writeExamSession(session);
    options.onFinish(session);
  }
  function snapshot() {
    return {
      ...selection(),
      id: attemptId,
      owner: options.owner,
      phase,
      adjustment: delta.valueAsNumber,
      ten: $('ten').checked,
      five: $('five').checked,
      alerts,
      elapsed,
      deadline: phase === 'running' ? started + limit : null,
      completedAt,
      endedByTimeout,
      marks: Object.fromEntries(Object.entries(marks).map(([q, a]) => [q, Number(a)])),
      mode,
      digitalMode,
      paperView,
      lastQuestion,
      fromPast: options.fromPast,
      updatedAt: Date.now(),
    };
  }
  function saveExam() {
    if (disposed || phase === 'idle')
      return;
    $('recoveryNotice').hidden = writeExamSession(snapshot());
  }
  function restoreExam(saved) {
    pending = null;
    options.invalid = false;
    options.fromPast = saved.fromPast === true;
    year.value = saved.year;
    subject.value = saved.subject;
    configure(true);
    formType.value = saved.examType;
    delta.value = String(saved.adjustment);
    $('ten').checked = saved.ten === true;
    $('five').checked = saved.five === true;
    configure(false);
    attemptId = saved.id;
    completedAt = saved.completedAt;
    endedByTimeout = saved.endedByTimeout;
    mode = [0, 1, 2].includes(saved.mode) ? saved.mode : 0;
    digitalMode = mode || (saved.digitalMode === 2 ? 2 : 1);
    syncTimeMode();
    marks = Object.fromEntries(Object.entries(saved.marks).map(([q, a]) => [q, String(a)]));
    lastQuestion = Number.isInteger(saved.lastQuestion) && saved.lastQuestion >= 1 && saved.lastQuestion <= total ? saved.lastQuestion : 1;
    paperView = ['full', 'zoom', 'answers'].includes(saved.paperView) ? saved.paperView : 'full';
    alerts = Array.isArray(saved.alerts) ? [10, 5].filter(m => saved.alerts.includes(m)) : [];
    const clockElapsed = saved.phase === 'running' ? limit + Date.now() - saved.deadline : 0;
    elapsed = Math.min(limit, Math.max(0, saved.elapsed, clockElapsed));
    if (saved.phase === 'result') {
      options.onFinish(saved);
      return;
    }
    setPhase(saved.phase);
    draw();
    if (phase === 'running' && elapsed >= limit) {
      completedAt = saved.deadline;
      finish(true);
      return;
    }
    openSheet();
    update();
  }
  function init() {
    year.value = options.selection.year;
    subject.value = options.selection.subject;
    configure(true);
    formType.value = options.selection.examType;
    if (!formType.value)
      formType.value = 'odd';
    configure(false);
    if (!pending)
      return;
    if (options.resume) {
      restoreExam(pending);
    }
    else if (pending.phase !== 'result') {
      $('pending').hidden = false;
      $('pendingLabel').textContent = examYearLabel(pending.year) + ' ' + subjectLabels[pending.subject] + ' 응시를 이어갈 수 있어요.';
      $('continueExam').onclick = () => restoreExam(pending);
    }
  }
  init();
  return () => {
    disposed = true;
    listeners.abort();
    resizeObserver.disconnect();
    clearInterval(ticker);
    clearTimeout(flashTimeout);
    clearTimeout(toastTimeout);
    clearTimeout(entranceTimeout);
    document.body.classList.remove('exam-in-progress');
    exitFullscreen();
    root.replaceChildren();
  };
}
