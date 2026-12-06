;(function () {
  // Injected into the authenticated jwglxt page. It reads only the fields the
  // app needs and never sends HTML, cookies or student identity across the bridge.
  var KEY = '__LAKESIDE_ZF_HANDOFF_KEY__'
  var KIND = '__LAKESIDE_ZF_IMPORT_KIND__'
  var VERSION = __LAKESIDE_ZF_IMPORT_VERSION__
  var MOBILE_INDEX = '__LAKESIDE_ZF_MOBILE_INDEX__'
  var MOBILE_API = '__LAKESIDE_ZF_MOBILE_API__'
  var PC_API = '__LAKESIDE_ZF_PC_API__'
  var RUN_KEY = '__lakeside_zf_reader__'
  if (window[RUN_KEY] === true) return
  window[RUN_KEY] = true

  function hasOwn(object, key) { return Object.prototype.hasOwnProperty.call(object, key) }
  function bridgeReady() { return Boolean(window.plus && window.plus.storage && typeof window.plus.storage.setItem === 'function') }
  function emit(status, message, extra) {
    try {
      if (!bridgeReady()) return false
      var packet = { kind: KIND, version: VERSION, status: status }
      if (message) packet.message = textOf(message, 180)
      extra = extra || {}
      for (var key in extra) if (hasOwn(extra, key)) packet[key] = extra[key]
      window.plus.storage.setItem(KEY, JSON.stringify(packet))
      return true
    } catch (_) {
      return false
    } finally {
      if (status === 'complete' || status === 'error') window[RUN_KEY] = false
    }
  }
  function waitForBridge(run) {
    var started = false, attempts = 0
    function attempt() {
      if (started) return
      if (!bridgeReady()) {
        if (attempts++ < 100) setTimeout(attempt, 150)
        return
      }
      started = true
      Promise.resolve().then(run)
    }
    document.addEventListener('plusready', attempt, false)
    attempt()
  }
  function textOf(value, max) {
    var text = String(value == null ? '' : value)
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;|&#160;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    return text.slice(0, max || 160)
  }
  function hidden(html, id) {
    var tag = new RegExp('<input[^>]*\\bid=["\\\']' + id + '["\\\'][^>]*>', 'i').exec(html)
    if (!tag) return ''
    var value = /\bvalue=["']([^"']*)["']/i.exec(tag[0])
    return value ? textOf(value[1], 120) : ''
  }
  function looksLoggedOut(text) {
    return /login_slogin\.html|id=["']yhm["']|name=["']yhm["']/i.test(String(text || ''))
  }
  function safeJson(text) {
    try { return JSON.parse(String(text || '')) } catch (_) { return null }
  }
  function fetchText(url, options) {
    return fetch(url, options || { credentials: 'include' }).then(function (response) {
      if (!response || !response.ok) throw new Error('HTTP ' + (response && response.status ? response.status : '0'))
      return response.text()
    })
  }
  function postForm(url, data) {
    var parts = []
    for (var key in data) if (hasOwn(data, key)) parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(data[key]))
    return fetchText(url, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: parts.join('&')
    })
  }
  function readTerm(html) {
    var xnm = hidden(html, 'xnm_hide') || hidden(html, 'xnm')
    var xqm = hidden(html, 'xqm_hide') || hidden(html, 'xqm')
    var zs = hidden(html, 'zs_hide') || hidden(html, 'zs')
    var totalWeeks = hidden(html, 'zccd') || hidden(html, 'zccd_hide')
    var plain = String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]*>/g, ' ')
    var range = /第\s*(\d+)\s*周[^0-9]{0,80}(\d{4}-\d{2}-\d{2})\s*[\/~～—–-]\s*(\d{4}-\d{2}-\d{2})/.exec(plain)
    if (!zs && range) zs = range[1]
    if (!zs) zs = hidden(html, 'dqzc_hide') || hidden(html, 'dqzc')
    if (!totalWeeks) {
      var declared = /(?:zccd|zccd_hide)\s*[:=]\s*["']?(\d+)/i.exec(html)
      if (declared) totalWeeks = declared[1]
    }
    if (!xnm || !xqm) throw new Error('未识别到学期参数，请确认已登录并打开课表页。')
    if (!totalWeeks || Number(totalWeeks) < 1) throw new Error('未识别到教学周总数，请刷新课表页后重试。')
    return {
      xnm: xnm,
      xqm: xqm,
      zs: zs || '',
      totalWeeks: String(totalWeeks),
      weekStart: range ? range[2] : '',
      weekEnd: range ? range[3] : '',
      campus: ''
    }
  }
  function normalizeRow(row, week) {
    var weeks = textOf(row && row.zcd, 120)
    if (!weeks || weeks === '无' || !/\d/.test(weeks)) weeks = week ? '第' + week + '周' : ''
    return {
      name: textOf(row && row.kcmc, 100),
      code: textOf(row && row.kch, 80),
      teacher: textOf(row && row.xm, 100),
      day: textOf(row && row.xqj, 20) || textOf(row && row.xqjmc, 20),
      weekdayName: textOf(row && row.xqjmc, 20),
      sections: textOf(row && row.jcs, 40),
      weeks: weeks,
      location: textOf(row && row.cdmc, 120),
      campus: textOf(row && row.xqmc, 60)
    }
  }
  function normalizeRows(rows, week) {
    var out = []
    for (var index = 0; index < rows.length; index += 1) out.push(normalizeRow(rows[index], week))
    return out
  }
  function sortRows(rows) {
    return rows.sort(function (left, right) {
      var day = (parseInt(left.day, 10) || 0) - (parseInt(right.day, 10) || 0)
      if (day) return day
      return String(left.sections || '').localeCompare(String(right.sections || ''))
    })
  }
  function readPc(term) {
    return postForm(PC_API, { xnm: term.xnm, xqm: term.xqm, kzlx: 'ck' }).then(function (text) {
      if (looksLoggedOut(text)) throw new Error('登录已失效，请先在教务页面完成登录。')
      var json = safeJson(text)
      if (!json || !Array.isArray(json.kbList) || !json.kbList.length) return null
      return { rows: normalizeRows(json.kbList, 0), source: 'pc', failures: [] }
    }, function () { return null })
  }
  function readWeek(week, term, collected, failures) {
    return postForm(MOBILE_API, { doType: 'app', xnm: term.xnm, xqm: term.xqm, zs: String(week) }).then(function (text) {
      if (looksLoggedOut(text)) throw new Error('登录已失效，请先在教务页面完成登录。')
      var json = safeJson(text)
      if (!json || !Array.isArray(json.kbList)) {
        failures.push('第' + week + '周返回格式异常')
        return
      }
      var rows = normalizeRows(json.kbList, week)
      for (var index = 0; index < rows.length; index += 1) collected.push(rows[index])
    }, function (error) {
      var message = textOf(error && error.message, 180)
      failures.push(/登录已失效/.test(message) ? message : '第' + week + '周读取失败')
    })
  }
  function readWeeks(term) {
    var total = Math.max(1, Math.min(30, parseInt(term.totalWeeks, 10) || 1))
    var collected = [], failures = [], chain = Promise.resolve()
    var ladder = []
    for (var week = 1; week <= total; week += 4) {
      var batch = []
      for (var next = week; next < Math.min(week + 4, total + 1); next += 1) batch.push(next)
      ladder.push(batch)
    }
    ladder.forEach(function (batch) {
      chain = chain.then(function () {
        return Promise.all(batch.map(function (week) {
          return readWeek(week, term, collected, failures)
        }))
      })
    })
    return chain.then(function () {
      return { rows: sortRows(collected), source: 'mobile-weeks', failures: failures }
    }, function (error) {
      return { rows: sortRows(collected), source: 'mobile-weeks', failures: failures.concat([textOf(error && error.message, 180) || '逐周读取中断']) }
    })
  }
  function run() {
    if (/\/xtgl\/login_slogin\.html/i.test(String(location.pathname || '')) || document.getElementById('yhm')) {
      throw new Error('登录已失效，请先在教务页面完成登录。')
    }
    emit('progress', '正在读取学期参数…')
    return fetchText(MOBILE_INDEX, { credentials: 'include' }).then(function (html) {
      if (looksLoggedOut(html)) throw new Error('登录已失效，请先在教务页面完成登录。')
      var term = readTerm(html)
      emit('progress', '正在读取整学期课表…')
      return readPc(term).then(function (pc) {
        if (pc && pc.rows.length) {
          pc.term = term
          return pc
        }
        emit('progress', '整学期接口不可用，正在逐周读取…')
        return readWeeks(term).then(function (weeks) {
          weeks.term = term
          return weeks
        })
      })
    }).then(function (result) {
      var rows = result.rows || []
      if (!rows.length) {
        var reason = result.failures && result.failures.length ? ' ' + result.failures[0] : ''
        throw new Error('没有读到可保存的课程。' + reason)
      }
      var term = result.term || {}
      term.campus = term.campus || (rows[0] && rows[0].campus) || ''
      emit('complete', '已读取 ' + rows.length + ' 条课程安排。', {
        term: term,
        rows: rows,
        failures: result.failures || [],
        warnings: result.source === 'mobile-weeks' ? ['整学期接口不可用，已按教学周逐周读取。'] : [],
        source: result.source || 'pc'
      })
    }).catch(function (error) {
      emit('error', textOf(error && error.message, 180) || '正方课表读取失败，请返回课表页后重试。')
    })
  }
  waitForBridge(run)
})()
