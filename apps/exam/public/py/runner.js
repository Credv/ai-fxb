'use strict';
// skulpt.min.js 是 Skulpt 1.2.0 官方压缩版（MIT，github.com/skulpt/skulpt），随仓库带一份，不依赖外网 CDN
importScripts('skulpt.min.js', 'pylib.js');

var buf = '';
var lines = [];
var li = 0;

Sk.configure({
  output: function (t) {
    buf += t;
  },
  inputfun: function () {
    return li < lines.length ? lines[li++] : '';
  },
  inputfunTakesPrompt: true,
  execLimit: 4000,
  __future__: Sk.python3
});

self.onmessage = function (e) {
  var job = e.data || {};
  buf = '';
  lines = String(job.stdin || '').split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  li = 0;
  var err = '';
  var t0 = Date.now();
  try {
    Sk.importMainWithBody('<stdin>', false, String(job.code || ''), true);
  } catch (raw) {
    var text = raw && raw.toString ? raw.toString() : String(raw);
    var rows = text.split('\n').filter(function (x) {
      return x.trim() !== '';
    });
    err = rows.length ? rows[rows.length - 1] : text;
    if (err.indexOf('ExternalError: ') === 0) err = err.slice(13);
    if (err.indexOf('TimeLimitError') === 0) err = '运行超过 4 秒已停止，检查是不是少了退出条件';
  }
  self.postMessage({ id: job.id, out: buf, err: err, ms: Date.now() - t0 });
};

self.postMessage({ type: 'ready' });
