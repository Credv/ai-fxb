// 临时运行 Python：整套运行环境放在 web worker 里，点「运行」才去取，首屏不加载；
// 死循环先由 worker 内的 4 秒上限掐断，掐不断就把 worker 整个换掉，页面不会卡住。

export type PyRun = { out: string; err: string; ms: number };

const RUN_TIMEOUT = 8000;
const LOAD_TIMEOUT = 30000;

let worker: Worker | null = null;
let booting: Promise<Worker> | null = null;
let seq = 0;
const waiters = new Map<number, (r: PyRun) => void>();

function boot(): Promise<Worker> {
  if (booting) return booting;
  booting = new Promise<Worker>((resolve, reject) => {
    let w: Worker;
    try {
      w = new Worker(`${import.meta.env.BASE_URL}py/runner.js`);
    } catch (e) {
      reject(new Error(`这台电脑打不开运行环境（${e instanceof Error ? e.message : String(e)}）`));
      return;
    }
    const timer = setTimeout(() => {
      booting = null;
      w.terminate();
      reject(new Error('运行环境 30 秒还没准备好，可能是网络断了，过一会儿再点一次运行'));
    }, LOAD_TIMEOUT);

    w.onmessage = (e) => {
      const d = e.data || {};
      if (d.type === 'ready') {
        clearTimeout(timer);
        worker = w;
        resolve(w);
        return;
      }
      const done = waiters.get(d.id);
      if (done) {
        waiters.delete(d.id);
        done({ out: d.out || '', err: d.err || '', ms: d.ms || 0 });
      }
    };
    w.onerror = (e) => {
      clearTimeout(timer);
      booting = null;
      w.terminate();
      reject(new Error(`运行环境没能加载（${e.message || '取不到文件'}）`));
    };
  });
  return booting;
}

/** 跑一段程序，拿到打印出来的内容和最后一行报错 */
export async function runPython(code: string, stdin: string): Promise<PyRun> {
  const w = await boot();
  const id = ++seq;
  return new Promise<PyRun>((resolve) => {
    const timer = setTimeout(() => {
      waiters.delete(id);
      if (worker) worker.terminate();
      worker = null;
      booting = null;
      resolve({ out: '', err: '程序运行时间过长，已经停掉。检查循环是不是少了退出条件。', ms: RUN_TIMEOUT });
    }, RUN_TIMEOUT);
    waiters.set(id, (r) => {
      clearTimeout(timer);
      resolve(r);
    });
    w.postMessage({ id, code, stdin });
  });
}
