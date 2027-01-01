export type UcasExtractionAction = 'personal' | 'detail' | 'course-meta' | 'outline' | 'auto'

export interface UcasExtractionConfig {
  storageKey: string
  kind: string
  action?: UcasExtractionAction
  detailOrigin?: string
  fallbackName?: string
  term?: string
  code?: string
}

/** The first visit to jwxk may need the menu's own click handler for SSO.
 * Keep the handoff in the logged-in document, including links opening a new tab. */
export function createUcasSelectedEntryScript(): string {
  return String.raw`;(function () {
    if (!/^https:\/\/(?:xkgodj\.ucas\.ac\.cn|xkgo\.ucas\.ac\.cn:3000)$/.test(location.origin)) return;
    var key = '__lakesideCancelSelectedEntry';
    if (typeof window[key] === 'function') return;
    var timer, originalOpen = window.open, initial = location.pathname, attempts = 0, expanded = false;
    var list = 'https://jwxk.ucas.ac.cn/courseManage/selectedCourse';
    function stop() {
      clearTimeout(timer);
      if (window.removeEventListener) window.removeEventListener('pagehide', stop);
      if (window.open === openHere) window.open = originalOpen;
      if (window[key] === stop) delete window[key];
    }
    window[key] = stop;
    if (window.addEventListener) window.addEventListener('pagehide', stop);
    function target(raw) {
      if (!raw) return '';
      try {
        var link = new URL(raw, document.baseURI || location.href);
        if (link.username || link.password) return '';
        // The sidebar can advertise the legacy HTTP form of the SEP handoff.
        // Keep its site route in this WebView and always use the HTTPS portal.
        if (link.hostname === 'sep.ucas.ac.cn' && /^https?:$/.test(link.protocol)) {
          var route = link.pathname.match(/\/portal\/site\/.+$/i);
          return route ? 'https://sep.ucas.ac.cn' + route[0] + link.search + link.hash : '';
        }
        if (link.origin !== location.origin && link.origin !== 'https://jwxk.ucas.ac.cn') return '';
        if (/^\/courseManage\/selectedCourse(?:;[^/?#]*)?\/?$/i.test(link.pathname)) return link.href;
        if (link.origin === 'https://jwxk.ucas.ac.cn' && /^\/(?:login|main|redirect)\/?$/i.test(link.pathname)) return link.href;
        // Local SSO redirects can carry the destination as a parameter.
        if (/[?&][^=&]+=(?:https:\/\/jwxk\.ucas\.ac\.cn)?\/courseManage\/selectedCourse\/?(?:[&#?]|$)/i.test(decodeURIComponent(link.search))) return link.href;
      } catch (_) {}
      return '';
    }
    function openHere(raw) {
      var next = target(raw);
      if (!next) return originalOpen.apply(window, arguments);
      stop();
      location.assign(next);
      return null;
    }
    function follow(node, direct, dataOnly) {
      if (!node.click) { stop(); location.assign(direct || list); return; }
      var prior = node.getAttribute('target');
      try {
        if (node.setAttribute) node.setAttribute('target', '_self');
        if (typeof originalOpen === 'function') window.open = openHere;
        // Don't interrupt a slow SSO request by starting a second navigation.
        if (dataOnly) timer = setTimeout(function () {
          stop();
          if (location.pathname === initial) location.assign(direct);
        }, 4000);
        node.click();
      } catch (_) {
        stop();
        location.assign(direct || list);
      } finally {
        if (prior != null && node.setAttribute) node.setAttribute('target', prior);
        else if (node.removeAttribute) node.removeAttribute('target');
      }
    }
    function findMenu() {
      if (location.pathname !== initial) { stop(); return; }
      if (document.readyState === 'loading' && attempts++ < 8) { timer = setTimeout(findMenu, 200); return; }
      var nodes = document.querySelectorAll('a, button, [role="menuitem"], [onclick], [data-url], [data-href], [data-link]');
      var parent = null, alternative = null;
      for (var i = 0; i < nodes.length; i++) {
        var node = nodes[i], label = String(node.textContent || '').replace(/\s+/g, '');
        if (!/^(已选课程|已选择的课程|选修课程)$/.test(label) || node.disabled || (node.form && node.type === 'submit')) continue;
        var href = String(node.getAttribute('href') || '').trim();
        var data = String(node.getAttribute('data-url') || node.getAttribute('data-href') || node.getAttribute('data-link') || '').trim();
        var placeholder = !href || href.charAt(0) === '#' || /^javascript:\s*(?:void\s*\(\s*0\s*\))?\s*;?$/i.test(href);
        if (label === '选修课程') {
          if (placeholder && !data && node.click && node.getAttribute('aria-expanded') !== 'true') parent = node;
          continue;
        }
        var popup = href.match(/^javascript:\s*(?:window\.)?open\(\s*['"]([^'"]+)['"](?:\s*,\s*['"][^'"]*['"])*\s*\)\s*;?$/i);
        var link = target(popup ? popup[1] : href), extra = target(data);
        // A plain SEP anchor is already the authenticated entry. Never click
        // the original insecure href or skip directly to the list server.
        if (label === '已选课程' && /^https:\/\/sep\.ucas\.ac\.cn\/portal\/site\//i.test(link)) {
          stop();
          location.assign(link);
          return;
        }
        if ((!placeholder && !link) || (data && !extra)) continue;
        if (label === '已选课程') { follow(node, extra || link, placeholder && extra); return; }
        if (extra || link) alternative = { node: node, direct: extra || link, dataOnly: placeholder && extra };
      }
      if (alternative) { follow(alternative.node, alternative.direct, alternative.dataOnly); return; }
      if (parent && !expanded) { expanded = true; try { parent.click(); } catch (_) {} }
      if (attempts++ < 8) { timer = setTimeout(findMenu, 200); return; }
      stop();
      location.assign(list);
    }
    findMenu();
  })();`
}

export const cancelUcasSelectedEntryScript = ';if(typeof window.__lakesideCancelSelectedEntry==="function")window.__lakesideCancelSelectedEntry();'

/**
 * Read one authenticated document and return a small, versioned packet through
 * the temporary HTML5+ bridge. HTML, cookies and form fields stay in the
 * school WebView; only the fields needed by the app cross the bridge.
 */
export function createCurrentUcasExtractionScript(config: UcasExtractionConfig): string {
  const action = config.action || (config.fallbackName ? 'detail' : 'auto')
  const detailOrigin = config.detailOrigin || 'https://xkcts.ucas.ac.cn:8443'
  return String.raw`;(function () {
  var KEY = ${JSON.stringify(config.storageKey)};
  var KIND = ${JSON.stringify(config.kind)};
  var ACTION = ${JSON.stringify(action)};
  var TERM = ${JSON.stringify(config.term || '')};
  var EXPECTED_CODE = ${JSON.stringify(config.code || '')};
  var DETAIL_ORIGIN = ${JSON.stringify(detailOrigin)};
  var COURSE_ORIGIN = 'https://xkgo.ucas.ac.cn:3000';
  var SELECTED_ROUTE = '/courseManage/selectedCourse';
  var FALLBACK_NAME = ${JSON.stringify(config.fallbackName || '')};
  var STATUS_ID = '__lakeside-ucas-import-status__';
  var PATH = String(location.pathname || '').toLowerCase();
  if (ACTION === 'auto') {
    if (/coursetime/.test(PATH)) ACTION = 'detail';
    else if (PATH.indexOf(SELECTED_ROUTE.toLowerCase()) >= 0 || PATH.indexOf('/coursemanage/main') >= 0) ACTION = 'course-meta';
    else ACTION = 'personal';
  }
  var RUN_KEY = '__lakeside_ucas_reader_' + ACTION;
  if (window[RUN_KEY] === true) return;
  window[RUN_KEY] = true;

  function clean(value, fallback, max) {
    var text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
    return (text || fallback || '').slice(0, max || 160);
  }
  function normalized(value) { return clean(value, '', 180).replace(/[：:\s]/g, '').toLowerCase(); }
  function uniqueNumbers(values) {
    var out = [];
    for (var i = 0; i < values.length; i++) if (out.indexOf(values[i]) < 0) out.push(values[i]);
    return out.sort(function (a, b) { return a - b; });
  }
  function bridgeReady() { return Boolean(window.plus && window.plus.storage && typeof window.plus.storage.setItem === 'function'); }
  function hostName() { try { return String(location.hostname || new URL(location.href).hostname || '').toLowerCase(); } catch (_) { return ''; } }
  function isCourseHost() { return location.origin === COURSE_ORIGIN || location.origin === 'https://xkgodj.ucas.ac.cn'; }
  function isSelectedPage() {
    return (isCourseHost() || location.origin === 'https://jwxk.ucas.ac.cn') &&
      /^\/courseManage\/selectedCourse(?:;[^/?#]*)?\/?$/i.test(location.pathname);
  }
  function termKey(raw) {
    var text = String(raw || '').replace(/\s+/g, '');
    var years = text.match(/(20\d{2})(?:[-–—－~～至]+(20\d{2}))?(?:学年|年)?/);
    if (!years) return '';
    var season = text.match(/[春秋夏]/);
    var part = season ? season[0] : /第[一1]学期/.test(text) ? '秋' : /第[二2]学期/.test(text) ? '春' : '';
    return part ? (part !== '秋' && years[2] || years[1]) + part : '';
  }
  function pageTerm(doc, personal) {
    var text = String(doc.body && (doc.body.innerText || doc.body.textContent) || '');
    var lines = text.split(/[\n\r]+/);
    for (var i = 0; i < lines.length; i++) {
      if (personal ? !/个人课表/.test(lines[i]) : !/学期/.test(lines[i])) continue;
      var term = termKey(lines[i].split(/提示[：:]/)[0]);
      if (term) return term;
    }
    return '';
  }
  function showStatus(message, failed) {
    try {
      var node = document.getElementById(STATUS_ID);
      if (!node) {
        node = document.createElement('div');
        node.id = STATUS_ID;
        node.style.cssText = 'position:fixed!important;right:16px!important;bottom:16px!important;z-index:2147483647!important;max-width:320px!important;padding:10px 13px!important;border-radius:10px!important;background:#203047!important;color:#fff!important;font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif!important;box-shadow:0 8px 24px rgba(32,48,71,.28)!important;pointer-events:none!important;';
        (document.body || document.documentElement).appendChild(node);
      }
      node.textContent = message;
      node.style.background = failed ? '#9c5c52' : '#203047';
    } catch (_) {}
  }
  function emit(status, message, extra) {
    if (message) showStatus(message, status === 'error');
    try {
      if (!bridgeReady()) return false;
      var packet = { kind: KIND, version: 1, status: status, message: message || '' };
      extra = extra || {};
      for (var key in extra) if (Object.prototype.hasOwnProperty.call(extra, key)) packet[key] = extra[key];
      window.plus.storage.setItem(KEY, JSON.stringify(packet));
      return true;
    } catch (_) { return false; }
    finally { if (status !== 'progress') window[RUN_KEY] = false; }
  }
  function waitForBridge(run) {
    var started = false, attempts = 0;
    function attempt() {
      if (started) return;
      if (!bridgeReady()) { if (attempts++ < 100) setTimeout(attempt, 150); return; }
      started = true;
      Promise.resolve().then(run).catch(function () { emit('error', '读取过程中出现问题，请返回教务课程页面后重试。'); });
    }
    document.addEventListener('plusready', attempt, false);
    attempt();
  }
  function numberList(value, max) {
    var text = clean(value, '', 500), odd = text.indexOf('单') >= 0, even = text.indexOf('双') >= 0;
    var pieces = text.match(/\d+\s*(?:[-~～至—–]\s*\d+)?/g) || [], values = [];
    for (var i = 0; i < pieces.length; i++) {
      var match = pieces[i].match(/(\d+)\s*(?:[-~～至—–]\s*(\d+))?/);
      if (!match) continue;
      var start = Number(match[1]), end = Number(match[2] || match[1]);
      if (start < 1 || end < start || end > max) continue;
      for (var n = start; n <= end; n++) if ((!odd || n % 2 === 1) && (!even || n % 2 === 0)) values.push(n);
    }
    return uniqueNumbers(values);
  }
  function weekday(value) {
    var match = String(value || '').match(/(?:星期|周|礼拜)\s*([一二三四五六日天])/);
    return match ? ({ '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 7, '天': 7 }[match[1]] || 0) : 0;
  }
  function sections(value) {
    var text = clean(value, '', 400), index = text.search(/[一二三四五六日天]/), tail = index >= 0 ? text.slice(index + 1) : text;
    var list = numberList(tail, 13);
    return list.length ? list : numberList(text, 13);
  }
  function timeValue(value) { var day = weekday(value), list = sections(value); return day && list.length ? { day: day, sections: list } : null; }
  function weeks(value) { return numberList(value, 30); }
  function cells(row) {
    var nodes = row.querySelectorAll('th, td'), values = [];
    for (var i = 0; i < nodes.length; i++) values.push(clean(nodes[i].innerText || nodes[i].textContent, '', 220));
    return values;
  }
  function place(value) {
    var text = clean(value, '地点待确认', 120).replace(/^(?:上课)?(?:地点|教室|场地)\s*[:：]?\s*/i, '').replace(/[。；;，,]+$/, '').trim();
    return !text || /^(?:-|—|——|暂无|未安排|待定|地点待确认)$/i.test(text) ? '地点待确认' : text;
  }
  function looksLocation(value) {
    var text = clean(value, '', 120);
    if (!text || timeValue(text) || /(?:第\s*\d|单周|双周)/.test(text)) return false;
    if (/^(?:课程名称|课程编码|课程代码|开课周|星期节次|教室|考试方式|主讲教师|首席教授)$/i.test(normalized(text))) return false;
    if (/学院$/.test(text)) return false;
    return /(?:教|楼|栋|室|校区|实验|机房|馆|中心|院|体育|报告厅|阶梯|会议|园|线上|腾讯|ZOOM|网络)/i.test(text) || (/\d{2,}/.test(text) && /[^\d\s]/.test(text));
  }
  function addMeeting(target, value) {
    if (!value || !value.sections || !value.weeks || !value.sections.length || !value.weeks.length) return;
    for (var i = 0; i < target.length; i++) {
      var item = target[i];
      if (item.day === value.day && item.sections.join(',') === value.sections.join(',') && item.weeks.join(',') === value.weeks.join(',')) {
        if (place(item.location) === '地点待确认' && place(value.location) !== '地点待确认') item.location = place(value.location);
        return;
      }
    }
    target.push({ day: value.day, sections: uniqueNumbers(value.sections), weeks: uniqueNumbers(value.weeks), location: place(value.location) });
  }
  function meetingFromValues(values, creditIndex) {
    var time = null, weekValues = [], timeIndex = -1, weekIndex = -1;
    for (var i = 0; i < values.length; i++) {
      if (!time) { time = timeValue(values[i]); if (time) timeIndex = i; }
      if (!weekValues.length && /(?:周|单双)/.test(values[i])) { weekValues = weeks(values[i]); if (weekValues.length) weekIndex = i; }
    }
    if (!time || !weekValues.length) return null;
    var location = '';
    for (var candidateIndex = 0; candidateIndex < values.length; candidateIndex++) {
      var candidate = clean(values[candidateIndex], '', 120);
      if (candidateIndex !== timeIndex && candidateIndex !== weekIndex && candidateIndex !== creditIndex && looksLocation(candidate)) { location = candidate; break; }
    }
    return { day: time.day, sections: time.sections, weeks: weekValues, location: place(location) };
  }
  function usefulName(value) {
    var text = clean(value, '', 120);
    return Boolean(text && /[\u4e00-\u9fffA-Za-z]/.test(text) && !/^(?:序号|课程名称|课程名|课程编码|课程代码|开课单位|课程属性|培养层次|所属学科\/?专业|课时\/?学分|限选|已选|开课周|星期节次|教室|授课方式|考试方式|首席教授|主讲教师|助教|教学|学位课)$/.test(text));
  }
  function courseName(values, row) {
    if (values.length >= 12 && usefulName(values[3])) return values[3];
    var anchors = row.querySelectorAll('a');
    for (var i = 0; i < anchors.length; i++) { var text = clean(anchors[i].innerText || anchors[i].textContent, '', 100); if (usefulName(text)) return text; }
    return '';
  }
  function courseCode(values, row) {
    var pattern = /^(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9][A-Za-z0-9-]{7,}$/;
    for (var i = 0; i < values.length; i++) if (pattern.test(clean(values[i], '', 80))) return clean(values[i], '', 80);
    try { var match = String(row.outerHTML || '').match(/(?:courseCode|course-code|courseId|course_id|courseid|课程编码|课程代码)[^\dA-Za-z]*([\dA-Za-z-]{8,})/i); if (match && pattern.test(match[1])) return match[1]; } catch (_) {}
    return '';
  }
  function addCourse(target, value) {
    if (!value || !value.name || !value.meetings || !value.meetings.length) return;
    var existing = null;
    for (var i = 0; i < target.length; i++) if (target[i].name === value.name && (!value.code || !target[i].code || target[i].code === value.code)) { existing = target[i]; break; }
    if (!existing) { existing = { name: value.name, teacher: '教师待确认', meetings: [] }; if (value.code) existing.code = value.code; target.push(existing); }
    if (!existing.code && value.code) existing.code = value.code;
    if (existing.credits === undefined && value.credits !== undefined) existing.credits = value.credits;
    for (var j = 0; j < value.meetings.length; j++) addMeeting(existing.meetings, value.meetings[j]);
  }
  function coursesFromRows(doc) {
    var rows = doc.querySelectorAll('tr'), courses = [], previous = '', header = null, table = null;
    for (var i = 0; i < rows.length; i++) {
      var values = cells(rows[i]), currentTable = rows[i].closest && rows[i].closest('table');
      if (table !== currentTable) { header = null; table = currentTable; }
      var columns = metaHeader(values);
      if (columns) { header = columns; continue; }
      var creditIndex = header && values.length === header.count ? header.credits : -1;
      var meeting = meetingFromValues(values, creditIndex), name = courseName(values, rows[i]) || previous;
      if (creditIndex >= 0 && usefulName(values[header.name])) name = values[header.name];
      if (!meeting || !name) continue;
      var code = courseCode(values, rows[i]), item = { name: name, teacher: '教师待确认', meetings: [meeting] };
      if (code) item.code = code;
      if (creditIndex >= 0) item.credits = readCredits(header.creditKey, values[creditIndex]);
      addCourse(courses, item); previous = name;
    }
    return courses;
  }
  function detailId(raw) {
    var text = String(raw || '').replace(/&amp;/gi, '&').replace(/\\\//g, '/');
    try { if (/%(?:2f|3a|3d|27|22|3f)/i.test(text)) text = decodeURIComponent(text); } catch (_) {}
    var match = text.match(/(?:^|[^\d])(?:course\/coursetime|coursetime)[^\d]{0,40}(\d{3,})/i);
    if (!match) match = text.match(/(?:course(?:Time)?Id|course_id|courseid|coursetimeid)[\\/\s:=?'"-]*(\d{3,})/i);
    return match ? match[1] : '';
  }
  function safeDetailUrl(raw, base) {
    var id = detailId(raw); if (!id) return '';
    var direct = String(DETAIL_ORIGIN || '').replace(/\/$/, '') + '/course/coursetime/' + id, navigation = '';
    try {
      var candidate = new URL(String(raw || '').trim(), base), origin = candidate.origin.toLowerCase();
      if ((origin === 'https://xkcts.ucas.ac.cn:8443' || origin === 'https://jwxk.ucas.ac.cn') && /^\/course\/coursetime\/\d+\/?$/i.test(candidate.pathname) && detailId(candidate.pathname) === id) direct = candidate.href;
      else if (origin === 'https://sep.ucas.ac.cn' && /^\/portal\/site\//i.test(candidate.pathname)) navigation = candidate.href;
    } catch (_) {}
    return { url: direct, navigationUrl: navigation && navigation !== direct ? navigation : '' };
  }
  function detailLinks(doc, base) {
    var nodes = [], selectors = ['a[href], a', '[data-href]', '[data-url]', '[onclick]'];
    for (var s = 0; s < selectors.length; s++) { var list = doc.querySelectorAll(selectors[s]); for (var n = 0; n < list.length; n++) if (nodes.indexOf(list[n]) < 0) nodes.push(list[n]); }
    var links = [], seen = {};
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i], raw = '', found = null, attrs = ['href', 'data-href', 'data-url', 'data-link', 'onclick'];
      for (var a = 0; a < attrs.length && !found; a++) {
        var candidate = '';
        try { candidate = node.getAttribute(attrs[a]) || ''; } catch (_) {}
        if (!candidate) continue;
        var candidateFound = safeDetailUrl(candidate, base);
        if (candidateFound) { raw = candidate; found = candidateFound; }
      }
      if (!found) { try { raw = String(node.outerHTML || ''); } catch (_) {} found = safeDetailUrl(raw, base); }
      if (!found || seen[found.url]) continue;
      seen[found.url] = true;
      var record = { url: found.url, label: clean(node.innerText || node.textContent, '课程详情', 100) };
      if (found.navigationUrl) record.navigationUrl = found.navigationUrl;
      links.push(record);
    }
    return links;
  }
  function fieldValues(doc, labels) {
    var values = [];
    function add(value) { var text = clean(value, '', 180); if (text && values.indexOf(text) < 0) values.push(text); }
    var rows = doc.querySelectorAll('tr');
    for (var i = 0; i < rows.length; i++) { var row = cells(rows[i]); for (var j = 0; j < labels.length; j++) if (normalized(row[0]) === normalized(labels[j])) add(row.slice(1).join(' ')); }
    var body = String(doc.body && (doc.body.innerText || doc.body.textContent) || '').split(/\n+/);
    for (var lineIndex = 0; lineIndex < body.length; lineIndex++) {
      var line = clean(body[lineIndex], '', 260);
      for (var labelIndex = 0; labelIndex < labels.length; labelIndex++) { var offset = line.indexOf(labels[labelIndex]); if (offset >= 0) add(line.slice(offset + labels[labelIndex].length).replace(/^\s*[:：]?\s*/, '')); }
    }
    return values;
  }
  function field(doc, labels) { return fieldValues(doc, labels)[0] || ''; }
  function detailFields(doc) {
    var specs = [{ kind: 'time', labels: ['上课时间', '课程时间'] }, { kind: 'location', labels: ['上课地点', '地点', '教室', '场地'] }, { kind: 'weeks', labels: ['上课周次', '上课周', '周次'] }], result = [];
    function add(kind, value) { var text = clean(value, '', 220); if (text && !specs.some(function (spec) { return spec.labels.some(function (label) { return normalized(text) === normalized(label); }); })) result.push({ kind: kind, value: text }); }
    var rows = doc.querySelectorAll('tr');
    for (var r = 0; r < rows.length; r++) {
      var values = cells(rows[r]), first = values[0] || '';
      for (var s = 0; s < specs.length; s++) {
        var spec = specs[s], firstText = normalized(first), matched = false;
        for (var l = 0; l < spec.labels.length; l++) if (firstText.indexOf(normalized(spec.labels[l])) === 0) { matched = true; var rest = first.slice(spec.labels[l].length).replace(/^\s*[:：]?\s*/, ''); if (rest) add(spec.kind, rest); for (var v = 1; v < values.length; v++) add(spec.kind, values[v]); break; }
        if (matched) break;
      }
    }
    if (!result.length) {
      var body = String(doc.body && (doc.body.innerText || doc.body.textContent) || '').split(/\n+/);
      for (var b = 0; b < body.length; b++) for (var bs = 0; bs < specs.length; bs++) for (var bl = 0; bl < specs[bs].labels.length; bl++) { var offset = body[b].indexOf(specs[bs].labels[bl]); if (offset >= 0) add(specs[bs].kind, body[b].slice(offset + specs[bs].labels[bl].length).replace(/^\s*[:：]?\s*/, '')); }
    }
    return result;
  }
  function splitTimes(value) { var text = clean(value, '', 220), chunks = text.split(/(?=(?:星期|周|礼拜)\s*[一二三四五六日天])/).filter(Boolean); return chunks.length ? chunks : [text]; }
  function detailMeetingGroups(doc) {
    var fields = detailFields(doc), groups = [], current = null, cursor = { location: 0, weeks: 0 };
    function newGroup() { current = { time: '', location: '', weeks: '' }; groups.push(current); return current; }
    function assign(kind, value) { var target = null; for (var i = cursor[kind]; i < groups.length; i++) if (!groups[i][kind]) { target = groups[i]; cursor[kind] = i + 1; break; } if (!target) target = current || newGroup(); target[kind] = value; }
    for (var i = 0; i < fields.length; i++) { if (fields[i].kind === 'time') { var times = splitTimes(fields[i].value); for (var t = 0; t < times.length; t++) { if (current && (current.time || current.location || current.weeks)) current = null; newGroup().time = times[t]; } } else assign(fields[i].kind, fields[i].value); }
    ['location', 'weeks'].forEach(function (kind) { var values = fields.filter(function (item) { return item.kind === kind; }); if (values.length === 1 && groups.length > 1) for (var i = 0; i < groups.length; i++) if (!groups[i][kind]) groups[i][kind] = values[0].value; });
    return groups;
  }
  function parseDetail(doc) {
    var name = field(doc, ['课程名称', '课程名']);
    if (!name && FALLBACK_NAME && FALLBACK_NAME !== '当前课程') name = FALLBACK_NAME;
    if (!name) { var title = doc.querySelector('.course-name, .courseName, .mc-title, h1, h2, h3'); name = clean(title && (title.innerText || title.textContent), '当前课程', 100); }
    var code = field(doc, ['课程编码', '课程代码', '课程号']), meetings = [], groups = detailMeetingGroups(doc);
    for (var i = 0; i < groups.length; i++) { var time = timeValue(groups[i].time), list = weeks(groups[i].weeks); if (time && list.length) addMeeting(meetings, { day: time.day, sections: time.sections, weeks: list, location: place(groups[i].location) }); }
    if (!meetings.length) { var rows = doc.querySelectorAll('tr'); for (var r = 0; r < rows.length; r++) addMeeting(meetings, meetingFromValues(cells(rows[r]))); }
    var parsed = { name: name, teacher: field(doc, ['主讲教师', '授课教师', '任课教师']) || '教师待确认', meetings: meetings };
    var exam = field(doc, ['考试方式', '考核方式']);
    if (exam) parsed.exam = exam;
    if (code) parsed.code = code;
    var credits = detailCredits(doc);
    if (credits !== undefined) parsed.credits = credits;
    return parsed;
  }

  function creditKey(value) {
    var key = normalized(value).replace(/／/g, '/').replace(/学时/g, '课时');
    return /^(?:课程)?学分$/.test(key) ? '学分' : /^(?:课时\/?学分|学分\/?课时)$/.test(key) ? key : '';
  }
  function readCredits(key, value) {
    var text = clean(value, '', 80).replace(/／/g, '/');
    // A lone number in a combined column can be the contact hours alone.
    if (key !== '学分') {
      var parts = text.indexOf('/') >= 0 ? text.split(/\s*\/\s*/) : text.split(/\s+/);
      if (parts.length !== 2) return undefined;
      text = parts[key.indexOf('学分') === 0 ? 0 : 1];
    }
    var match = text.match(/^(\d+(?:\.\d+)?)\s*(?:学分)?$/);
    return match && Number(match[1]) <= 100 ? Number(match[1]) : undefined;
  }
  function detailCredits(doc) {
    var rows = doc.querySelectorAll('tr');
    for (var i = 0; i < rows.length; i++) {
      var values = cells(rows[i]);
      for (var j = 0; j + 1 < values.length; j++) {
        var key = creditKey(values[j]);
        if (key) {
          var credits = readCredits(key, values[j + 1]);
          if (credits !== undefined) return credits;
        }
      }
    }
    var lines = String(doc.body && (doc.body.innerText || doc.body.textContent) || '').split(/\n+/);
    for (var k = 0; k < lines.length; k++) {
      var field = lines[k].match(/^\s*([^:：]+)[:：]\s*(.+)$/);
      if (field && creditKey(field[1])) {
        var value = readCredits(creditKey(field[1]), field[2]);
        if (value !== undefined) return value;
      }
    }
  }

  function usefulMetaName(value) {
    var text = clean(value, '', 120);
    return Boolean(text && /[\u4e00-\u9fffA-Za-z]/.test(text) && !/^(?:序号|课程名称|课程名|课程编码|课程代码|开课单位|课程属性|培养层次|所属学科\/?专业|课时\/?学分|限选|已选|开课周|星期节次|教室|授课方式|考试方式|首席教授|主讲教师|助教|教学|学位课|是否学位课|删除)$/.test(text));
  }
  function usefulMetaTeacher(value) {
    var text = clean(value, '', 100).replace(/\s+/g, '');
    return Boolean(text && /[\u4e00-\u9fffA-Za-z]/.test(text) && !/^(?:主讲教师|授课教师|任课教师|首席教授|教师|暂无|未安排|待定|请选择|无|-|—|——)$/.test(text));
  }
  function metaDegree(value) { var text = clean(value, '', 40).replace(/\s+/g, ''); if (/^是/.test(text)) return true; if (/^否/.test(text)) return false; return undefined; }
  function metaHeader(values) {
    var header = { name: -1, code: -1, teacher: -1, degree: -1, exam: -1, credits: -1, term: -1, creditKey: '', count: values.length };
    for (var i = 0; i < values.length; i++) {
      var key = normalized(values[i]);
      if (header.name < 0 && /课程名称|课程名/.test(key)) header.name = i;
      if (header.code < 0 && /课程编码|课程代码|课程号/.test(key)) header.code = i;
      if (header.teacher < 0 && /主讲教师|授课教师|任课教师|首席教授/.test(key)) header.teacher = i;
      if (header.degree < 0 && /学位课|是否学位/.test(key)) header.degree = i;
      if (header.exam < 0 && /^(?:考试|考核)方式$/.test(key)) header.exam = i;
      if (header.term < 0 && /^(?:开课|选课|所属)?(?:学年)?学期$/.test(key)) header.term = i;
      var credit = creditKey(key);
      if (credit && (header.credits < 0 || credit === '学分')) { header.credits = i; header.creditKey = credit; }
    }
    return header.name >= 0 && (header.code >= 0 || header.teacher >= 0 || header.degree >= 0 || header.exam >= 0 || header.credits >= 0) ? header : null;
  }
  function addMeta(target, value) {
    if (!value || !value.name) return;
    var key = value.code ? 'code:' + normalized(value.code) : 'name:' + normalized(value.name), existing = null;
    for (var i = 0; i < target.length; i++) if ((target[i].code ? 'code:' + normalized(target[i].code) : 'name:' + normalized(target[i].name)) === key) { existing = target[i]; break; }
    if (!existing) { target.push(value); return; }
    if (!existing.code && value.code) existing.code = value.code;
    if (!existing.teacher && value.teacher) existing.teacher = value.teacher;
    if (existing.isDegreeCourse === undefined && value.isDegreeCourse !== undefined) existing.isDegreeCourse = value.isDegreeCourse;
    if (!existing.exam && value.exam) existing.exam = value.exam;
    if (existing.credits === undefined && value.credits !== undefined) existing.credits = value.credits;
  }
  // The course name opens the timetable, the code opens the public syllabus.
  // Never inspect the exam-time action or links outside these two cells.
  function selectedLink(row, header, record) {
    var nodes = row.querySelectorAll('th, td'), outlineId = '', found = null;
    function linksIn(cell, use) {
      if (!cell) return;
      var anchors = cell.querySelectorAll('a, [onclick], [data-url], [data-href], [data-course-id], [data-courseid]');
      if (!anchors.length) anchors = cell.querySelectorAll('a');
      var attrs = ['href', 'data-url', 'data-href', 'onclick'];
      for (var n = -1; n < anchors.length; n++) {
        var node = n < 0 ? cell : anchors[n];
        if (!node.getAttribute) continue;
        var courseId = node.getAttribute('data-course-id') || node.getAttribute('data-courseid');
        if (/^\d{3,12}$/.test(courseId)) use(cell === nodes[header.name] ? '/course/coursetime/' + courseId : '/public/courseOutlines?courseId=' + courseId);
        for (var a = 0; a < attrs.length; a++) {
          var raw = node.getAttribute(attrs[a]);
          if (raw) use(String(raw).replace(/&amp;/gi, '&'));
        }
      }
    }
    linksIn(nodes[header.code], function (raw) {
      var match = raw.match(/(?:^|['"\s])(?:https:\/\/jwcg\.ucas\.ac\.cn)?\/public\/courseOutlines\?courseId=(\d{3,12})(?!\d)/i);
      if (match) outlineId = match[1];
    });
    linksIn(nodes[header.name], function (raw) {
      if (found) return;
      var direct = raw.match(/(?:^|['"\s])((?:https:\/\/[^'"\s]+?)?\/course\/coursetime\/\d+\/?)(?=['"\s]|$)/i);
      var value = direct ? direct[1] : raw;
      if (/^(?:https?:)?\/\//i.test(value)) {
        try {
          var url = new URL(value, location.href);
          if (url.username || [COURSE_ORIGIN, 'https://xkgodj.ucas.ac.cn', 'https://jwxk.ucas.ac.cn',
              'https://xkcts.ucas.ac.cn:8443', 'https://sep.ucas.ac.cn'].indexOf(url.origin) < 0) return;
        } catch (_) { return; }
      }
      if (/coursetime/i.test(value)) found = safeDetailUrl(value, location.href);
    });
    // Some mobile renderings omit the name anchor. Both routes use the same numeric course id.
    if (!found && outlineId) found = safeDetailUrl('/course/coursetime/' + outlineId, location.href);
    if (!found) return null;
    var item = { url: found.url, label: record.name, code: record.code };
    if (found.navigationUrl) item.navigationUrl = found.navigationUrl;
    if (!record.teacher && record.code && (outlineId || location.origin === 'https://jwxk.ucas.ac.cn')) {
      item.outlineId = outlineId || detailId(found.url);
    }
    return item;
  }
  function courseMetaRows(doc, selected) {
    var tables = doc.querySelectorAll('table'), records = [];
    for (var t = 0; t < tables.length; t++) {
      var rows = tables[t].querySelectorAll('tr'), header = null;
      for (var h = 0; h < rows.length; h++) { header = metaHeader(cells(rows[h])); if (header) { header.row = h; break; } }
      if (!header) continue;
      for (var r = header.row + 1; r < rows.length; r++) {
        var values = cells(rows[r]), name = clean(values[header.name], '', 120);
        if (selected && header.term >= 0 && TERM) {
          var term = termKey(values[header.term]);
          if (term !== TERM) { if (term) selected.otherTerm = true; continue; }
        }
        if (!usefulMetaName(name)) { var anchors = rows[r].querySelectorAll('a'); for (var a = 0; a < anchors.length && !usefulMetaName(name); a++) name = clean(anchors[a].innerText || anchors[a].textContent, '', 120); }
        if (!usefulMetaName(name)) continue;
        var record = { name: name };
        if (header.code >= 0 && clean(values[header.code], '', 80)) record.code = clean(values[header.code], '', 80);
        if (header.teacher >= 0 && usefulMetaTeacher(values[header.teacher])) record.teacher = clean(values[header.teacher], '', 100);
        if (header.degree >= 0) { var degree = metaDegree(values[header.degree]); if (degree !== undefined) record.isDegreeCourse = degree; }
        if (header.exam >= 0) { var exam = clean(values[header.exam], '', 80); if (exam && !/^(?:考试方式|暂无|未安排|待定|请选择|无|-|—|——)$/.test(exam)) record.exam = exam; }
        if (header.credits >= 0) record.credits = readCredits(header.creditKey, values[header.credits]);
        addMeta(records, record);
        if (selected) {
          var link = selectedLink(rows[r], header, record);
          if (link) selected.links.push(link);
        }
      }
    }
    return records;
  }
  var metaAttempts = 0;
  function runCourseMeta() {
    var selected = isSelectedPage() ? { links: [], otherTerm: false } : null;
    if (!selected && (TERM || !isCourseHost())) { emit('error', '请登录选课系统后重试。'); return; }
    var records = courseMetaRows(document, selected);
    // The first login can render the roster after the WebView's loaded event.
    if (selected && !records.length && !selected.otherTerm && metaAttempts++ < 12) { setTimeout(runCourseMeta, 350); return; }
    emit('course-meta', '已读取 ' + records.length + ' 门已选课程。', {
      courseMeta: records, detailLinks: selected ? selected.links : [], otherTerm: !!(selected && selected.otherTerm), failures: []
    });
  }
  // The public outline is rendered after the page loads. Read only the header
  // for the exact class code, never the lesson numbers in the syllabus body.
  var outlineAttempts = 0;
  function runOutline() {
    if (location.origin !== 'https://jwcg.ucas.ac.cn' || location.pathname !== '/public/courseOutlines' || !EXPECTED_CODE) {
      emit('error', '未打开课程大纲。'); return;
    }
    var text = String(document.body && document.body.innerText || '').slice(0, 3000).split(/教学目的|教学目标|预修课程|大纲内容/)[0];
    var code = text.match(/课程(?:编码|代码|号)\s*[:：]?\s*([a-z0-9_-]+)/i);
    var teacher = text.match(/主讲教师\s*[:：]\s*([^\r\n]{1,100})/);
    if ((!code || !teacher) && outlineAttempts++ < 16) { setTimeout(runOutline, 250); return; }
    var info = {};
    if (code && normalized(code[1]) === normalized(EXPECTED_CODE)) {
      info.code = EXPECTED_CODE;
      if (teacher) info.teacher = clean(teacher[1].split(/(?:考试方式|考核方式|课程属性|课程类别|课程简介)\s*[:：]/)[0], '', 100);
      var exam = text.match(/(?:考试方式|考核方式)\s*[:：]\s*([^\s]{1,40})/);
      if (exam) info.exam = exam[1];
    }
    emit('outline', '', info);
  }
  async function runPersonal() {
    if (!isCourseHost() || !/^\/course\/personSchedule(?:;[^/?#]*)?\/?$/i.test(location.pathname)) { emit('error', '请从 SEP 进入选课系统后重试。'); return; }
    var actual = pageTerm(document, true);
    if (TERM && actual && actual !== TERM) {
      var menu = /已选课程/.test(String(document.body && (document.body.textContent || document.body.innerText) || '').replace(/\s+/g, ''));
      emit('error', '个人课表显示的是 ' + actual + '，无法核对 ' + TERM + ' 的课程。请在「已选课程」页重试，原课表已保留。', { retrySelectedMenu: menu });
      return;
    }
    emit('progress', '正在读取个人课表中的上课安排…');
    var courses = coursesFromRows(document), links = detailLinks(document, location.href);
    if (links.length) { emit('detail-links', '已找到 ' + links.length + ' 个课程详情，正在读取上课安排…', { courses: courses, failures: [], detailLinks: links }); return; }
    if (courses.length) { emit('complete', '已读取个人课表。', { courses: courses, failures: [] }); return; }
    emit('error', '未读到本学期的上课安排。请在选课系统中确认「已选课程」可以打开后重试。');
  }
  async function runDetail() {
    if (hostName() !== 'xkcts.ucas.ac.cn' && hostName() !== 'jwxk.ucas.ac.cn') { emit('error', '当前不是课程时间地点页面。'); return; }
    var actual = pageTerm(document, false);
    if (TERM && actual && actual !== TERM) { emit('error', '课程安排属于其他学期。'); return; }
    emit('progress', '正在读取课程时间、地点和周次…');
    var course = parseDetail(document);
    if (course.name && course.meetings.length) emit('complete', '已读取课程详情。', { detailId: detailId(PATH), courses: [course], failures: [] });
    else emit('error', '课程详情页未读到完整的时间、地点或周次。');
  }
  function run() { if (ACTION === 'outline') return runOutline(); if (ACTION === 'detail') return runDetail(); if (ACTION === 'course-meta') return runCourseMeta(); return runPersonal(); }
  waitForBridge(run);
})();`
}

/** Follow an intermediate SEP page when a course-time link uses a portal URL. */
export function createCurrentUcasPortalHandoffScript(config: Omit<UcasExtractionConfig, 'action'>): string {
  const detailOrigin = (config.detailOrigin || 'https://xkcts.ucas.ac.cn:8443').replace(/\/$/, '')
  return String.raw`;(function () {
  function isSep() { try { return location.origin.toLowerCase() === 'https://sep.ucas.ac.cn'; } catch (_) { return false; } }
  if (!isSep() || window.__lakesideUcasPortalGuard) return;
  window.__lakesideUcasPortalGuard = true;
  var KEY = ${JSON.stringify(config.storageKey)}, KIND = ${JSON.stringify(config.kind)};
  var DETAIL_ORIGIN = ${JSON.stringify(detailOrigin)}, COURSE_ORIGIN = /^\/portal\/site\/524\//i.test(location.pathname) ? 'https://xkgodj.ucas.ac.cn' : 'https://xkgo.ucas.ac.cn:3000';
  function blocked(url) { return /https:\/\/(?:xkgo\.ucas\.ac\.cn:3000|xkgodj\.ucas\.ac\.cn)\/user\/logout(?:[/?#]|$)/i.test(String(url || '')); }
  function guardLogout() {
    try {
      var NativeXHR = window.XMLHttpRequest, proto = NativeXHR && NativeXHR.prototype;
      if (proto && !proto.__lakesideLogoutGuard) {
        var nativeOpen = proto.open, nativeSend = proto.send;
        proto.open = function (method, url) { this.__lakesideLogoutBlocked = blocked(url); if (this.__lakesideLogoutBlocked) return nativeOpen.call(this, method, '/__lakeside_logout_blocked__'); return nativeOpen.apply(this, arguments); };
        proto.send = function () { if (this.__lakesideLogoutBlocked) { try { this.abort(); } catch (_) {} return; } return nativeSend.apply(this, arguments); };
        proto.__lakesideLogoutGuard = true;
      }
    } catch (_) {}
    try {
      var nativeFetch = window.fetch;
      if (typeof nativeFetch === 'function' && !nativeFetch.__lakesideLogoutGuard) {
        var guardedFetch = function (input) { var url = typeof input === 'string' ? input : input && input.url; if (blocked(url)) { var Ctor = window.Response || (typeof Response !== 'undefined' ? Response : null); return Ctor ? Promise.resolve(new Ctor('', { status: 204 })) : Promise.resolve({ ok: true, status: 204, text: function () { return Promise.resolve(''); } }); } return nativeFetch.apply(window, arguments); };
        guardedFetch.__lakesideLogoutGuard = true; window.fetch = guardedFetch;
      }
    } catch (_) {}
  }
  function emit(message) { try { if (window.plus && window.plus.storage) window.plus.storage.setItem(KEY, JSON.stringify({ kind: KIND, version: 1, status: 'progress', message: message })); } catch (_) {} }
  function target(raw) {
    try {
      var text = String(raw || '').replace(/&amp;/gi, '&').replace(/\\\//g, '/').trim(); if (!text) return '';
      if (/^(?:\/|\.\/|\.\.\/)course\/coursetime\/\d+(?:[/?#]|$)/i.test(text)) return DETAIL_ORIGIN + '/' + text.replace(/^(?:\/|\.\/|\.\.\/)+/, '');
      if (/^(?:\/|\.\/|\.\.\/)course(?:Manage)?(?:[/?#]|$)/i.test(text)) return COURSE_ORIGIN + '/' + text.replace(/^(?:\/|\.\/|\.\.\/)+/, '');
      var url = new URL(text, location.href), origin = url.origin.toLowerCase(), path = url.pathname + url.search + url.hash;
      if (origin === 'https://sep.ucas.ac.cn' && /^\/portal\/site\//i.test(url.pathname)) return url.href;
      if (origin === 'https://jwxk.ucas.ac.cn' && /^\/courseManage\/selectedCourse(?:;[^/?#]*)?\/?$/i.test(url.pathname)) return url.href;
      if ((origin === 'https://xkgo.ucas.ac.cn:3000' || origin === 'https://xkgodj.ucas.ac.cn') && /^\/(?:courseManage(?:[/?#]|$)|course\/personSchedule(?:[/?#]|$))/i.test(path)) return url.href;
      if (origin === DETAIL_ORIGIN.toLowerCase() && /^\/(?:login|main|redirect|course\/coursetime\/\d+)(?:[/?#]|$)/i.test(path)) return url.href;
    } catch (_) {}
    return '';
  }
  function guardOpen() {
    try { var nativeOpen = window.open; if (typeof nativeOpen !== 'function' || nativeOpen.__lakesidePortalGuard) return; var guardedOpen = function (raw) { var next = target(raw); if (next) { emit('正在通过当前窗口打开课程页面…'); try { location.href = next; } catch (_) {} return null; } return nativeOpen.apply(window, arguments); }; guardedOpen.__lakesidePortalGuard = true; window.open = guardedOpen; } catch (_) {}
  }
  function run() {
    guardLogout(); guardOpen();
    var metas = document.querySelectorAll('meta[http-equiv="refresh"], meta[http-equiv="Refresh"]'), raw = '';
    for (var i = 0; i < metas.length && !raw; i++) { var content = metas[i].getAttribute('content') || '', match = content.match(/url\s*=\s*(.+)$/i); if (match) raw = match[1].replace(/^['"]|['"]$/g, '').trim(); }
    if (!raw) { var markup = String(document.documentElement && document.documentElement.innerHTML || ''), found = markup.match(/https?:\/\/[^'"\s<>]*(?:xkcts\.ucas\.ac\.cn[^'"\s<>]*|course\/coursetime\/\d+[^'"\s<>]*)/i); raw = found ? found[0] : ''; }
    var next = target(raw); if (next) { emit('正在完成教务页面跳转…'); try { location.replace(next); } catch (_) { location.href = next; } }
  }
  guardLogout(); guardOpen(); if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, false); else run();
})();`
}
