import { PAPER_GROUPS } from '../data/papers';
import { SHEET_PREVIEWS } from '../data/sheetPreviews';
import {
  KNOWLEDGE_CHAPTERS,
  KNOWLEDGE_SOURCE,
  type KnowledgeBlock,
  type KnowledgeChapter,
} from '../data/knowledge';
import { REVIEW_CHAPTERS, REVIEW_SOURCE } from '../data/knowledgeReview';
import {
  EXAM_NAME,
  type IpTask,
  type Paper,
  type PythonTask,
  type Question,
  type Section,
  type SheetTask,
  type SingleChoice,
} from '../lib/types';

// 卷头的分数条照本卷自己两部分的名字与分值印，专项卷不是 40+60 也不能印成 40+60
function paperParts(paper: Paper) {
  const sum = (kind: Section['kind']) =>
    paper.sections
      .filter((s) => s.kind === kind)
      .reduce((n, s) => n + s.questions.reduce((m, q) => m + q.score, 0), 0);
  const short = (kind: Section['kind']) =>
    (paper.sections.find((s) => s.kind === kind)?.name ?? '').replace(/^第.部分\s*/, '');
  const theory = sum('theory');
  const practice = sum('practice');
  const theoryName = short('theory');
  const practiceName = short('practice');
  const summary = [
    theory > 0 ? `${theoryName} ${theory} 分` : '',
    practice > 0 ? `${practiceName} ${practice} 分` : ''
  ].filter(Boolean).join(' · ');
  return {
    theory,
    practice,
    theoryName,
    practiceName,
    summary: summary || `满分 ${paper.fullMark} 分`
  };
}

type Props = {
  paper: Paper | null;
  paperId: string;
};

const CHAPTER_NUMBERS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];

export default function PrintView({ paper, paperId }: Props) {
  if (paperId === 'knowledge') {
    return (
      <KnowledgeSummary
        chapters={KNOWLEDGE_CHAPTERS}
        source={KNOWLEDGE_SOURCE}
        title="信息技术知识点汇总"
        intro="按结构示意、核心概念、复习要点和易错点整理，配合示例帮助理解；建议在理解基础上结合题目练习。"
      />
    );
  }
  if (paperId === 'knowledge-review') {
    return (
      <KnowledgeSummary
        chapters={REVIEW_CHAPTERS}
        source={REVIEW_SOURCE}
        title="信息技术考前知识点速记"
        intro="只收选择题考得到的内容与做程序题必须会的 Python 语法，每条都附跑出来的结果"
      />
    );
  }
  if (paperId && !paper) {
    return (
      <main className="sheet print-shell">
        <PrintToolbar title="打印完整试卷" />
        <div className="page print-error" role="alert">
          <div className="section-pad">
            <h2>未找到试卷</h2>
            <p>试卷编号「{paperId}」不存在，请返回打印首页重新选择。</p>
            <div className="btn-row">
              <a className="btn" href="#/print">返回打印首页</a>
            </div>
          </div>
        </div>
      </main>
    );
  }
  if (paper) return <FullPaper paper={paper} />;
  return <PrintIndex />;
}

function PrintIndex() {
  return (
    <main className="sheet print-index">
      <header className="print-index-head">
        <div className="paper-print-kicker">普通高中学业水平合格性考试 · 信息技术</div>
        <h1>{EXAM_NAME}</h1>
        <p>选择一份完整试卷。学生卷与参考答案、解析分开排版，打印时请按需要选择页面。</p>
        <a className="btn btn--sm btn--ghost print-index-home" href="#/list">返回考试首页</a>
      </header>
      <section className="print-picker" aria-label="试卷打印列表">
        {PAPER_GROUPS.map((group) => (
          <div className="print-picker-group" key={group.id}>
            <h2 className="print-picker-group-title">
              {group.label}
              <span>{group.papers.length} 份</span>
            </h2>
            <div className={'print-picker-cards' + (group.id === 'xinkao' ? ' print-picker-cards--dense' : '')}>
              {group.papers.map((paper) => {
                const parts = paperParts(paper);
                const setNo = /第\s*(\d+)\s*套/.exec(paper.name)?.[1];
                const no = setNo ?? paper.name.replace('模拟试卷', '').replace(/[（）]/g, '');
                return (
                  <a className="print-picker-card" href={`#/print/${paper.id}`} key={paper.id}>
                    <span className="print-picker-no">{no.length <= 2 ? no : '专'}</span>
                    <span className="print-picker-main">
                      <strong>{paper.name}</strong>
                      <small>
                        {parts.summary} · {paper.minutes} 分钟
                      </small>
                    </span>
                    <span className="print-picker-action">打印完整试卷</span>
                  </a>
                );
              })}
            </div>
          </div>
        ))}
        <div className="print-picker-group">
          <h2 className="print-picker-group-title">
            复习资料
            <span>2 份</span>
          </h2>
          <div className="print-picker-cards">
            <a className="print-picker-card print-picker-card--knowledge" href="#/print/knowledge">
              <span className="print-picker-no">知</span>
              <span className="print-picker-main">
                <strong>信息技术知识点汇总</strong>
                <small>核心概念 · 复习要点 · 易错点 · 示例</small>
              </span>
              <span className="print-picker-action">打印知识点</span>
            </a>
            <a className="print-picker-card print-picker-card--knowledge" href="#/print/knowledge-review">
              <span className="print-picker-no">记</span>
              <span className="print-picker-main">
                <strong>信息技术考前知识点速记</strong>
                <small>选择题考点 · Python 语法 · 示例结果</small>
              </span>
              <span className="print-picker-action">打印考前速记</span>
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}

function PrintToolbar({ title }: { title: string }) {
  return (
    <header className="print-toolbar">
      <div>
        <strong>{title}</strong>
        <span>A4 打印预览</span>
      </div>
      <div className="btn-row">
        <a className="btn btn--sm btn--ghost" href="#/list">返回考试首页</a>
        <a className="btn btn--sm" href="#/print">全部试卷</a>
        <button className="btn btn--sm btn--primary" type="button" onClick={() => window.print()}>
          打印
        </button>
      </div>
    </header>
  );
}

function FullPaper({ paper }: { paper: Paper }) {
  let next = 1;
  const parts = paperParts(paper);
  const sections = paper.sections.map((section) => ({
    ...section,
    numbered: section.questions.map((question) => ({ question, number: next++ })),
  }));
  const theory = paper.sections
    .filter((section) => section.kind === 'theory')
    .flatMap((section) => section.questions)
    .filter((question): question is SingleChoice => question.type === 'single');

  return (
    <main className="sheet print-shell">
      <PrintToolbar title={`${paper.name} · 完整试卷`} />
      <article className="print-document theory-document" aria-label={`${paper.name}学生卷`}>
        <header className="paper-print-head">
          <div className="paper-print-kicker">{EXAM_NAME}</div>
          <h1>{EXAM_NAME}</h1>
          <p className="paper-print-subtitle">{paper.name} · 信息技术</p>
          <div className="paper-identification">
            <span>班级：<i /></span>
            <span>姓名：<i /></span>
            <span>考号：<i /></span>
          </div>
          <div className="paper-instructions">
            <strong>
              {parts.summary}
            </strong>
            <span>满分 {paper.fullMark} 分，考试时间 {paper.minutes} 分钟。</span>
          </div>
        </header>

        {sections.map((section) => (
          <section className="print-part" key={section.id}>
            <header className="print-part-head">
              <h2>{section.name}</h2>
              <p>{section.instruction}</p>
            </header>
            <div className="print-questions">
              {section.numbered.map(({ question, number }) => (
                <StudentQuestion key={question.id} question={question} number={number} />
              ))}
            </div>
          </section>
        ))}
      </article>

      <article className="print-document answer-document" aria-label={`${paper.name}参考答案与解析`}>
        <header className="answer-document-head">
          <div className="paper-print-kicker">{EXAM_NAME}</div>
          <h1>{paper.name} · 参考答案与解析</h1>
          <p>本部分供教师核对与讲评，学生用卷请勿提前发放。</p>
        </header>
        <TheoryAnswers paper={paper} questions={theory} />
        <OperationAnswers sections={sections} />
      </article>
    </main>
  );
}

function StudentQuestion({ question, number }: { question: Question; number: number }) {
  if (question.type === 'single') return <PrintQuestion question={question} number={number} />;
  if (question.type === 'python') return <PrintPython question={question} number={number} />;
  if (question.type === 'sheet') return <PrintSheet question={question} number={number} />;
  return <PrintIp question={question} number={number} />;
}

function PrintQuestion({ question, number }: { question: SingleChoice; number: number }) {
  return (
    <section className="print-question">
      <PrintHeading number={number} score={question.score} kind="单项选择题" />
      <div className="print-stem"><RichStem text={question.stem} /></div>
      <ol className="print-options">
        {question.options.map((option, index) => (
          <li key={index}>
            <span className="print-option"><span><b>{String.fromCharCode(65 + index)}.</b> {option}</span></span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function PrintPython({ question, number }: { question: PythonTask; number: number }) {
  const blanks = question.blanks ?? [];
  return (
    <section className="print-question print-operation">
      <PrintHeading number={number} score={question.score} kind="程序设计" />
      <div className="print-stem"><RichStem text={question.stem} /></div>
      {question.program ? <CodeEditor code={question.program} title="题目程序" /> : null}
      {question.requirements?.length ? (
        <ol className="print-step-list">
          {question.requirements.map((item, index) => <li key={index}>{item}</li>)}
        </ol>
      ) : null}
      <PrintAssets assets={question.assets ?? []} />
      {blanks.length ? (
        <div className="print-blanks">
          {blanks.map((blank) => (
            <div className="print-blank" key={blank.label}>
              <span>{blank.label}</span>
              <i style={{ minHeight: `${Math.max(1, blank.answer.split('\n').length) * 7}mm` }} />
            </div>
          ))}
        </div>
      ) : (
        <PrintWritingArea title="程序编写" lines={8} />
      )}
      <PrintShotBox title={blanks.length ? '需要时附运行结果截图' : '程序与运行结果截图'} />
    </section>
  );
}

function PrintSheet({ question, number }: { question: SheetTask; number: number }) {
  return (
    <section className="print-question print-operation">
      <PrintHeading number={number} score={question.score} kind="电子表格操作" />
      <div className="print-stem"><RichStem text={question.stem} /></div>
      <ol className="print-step-list">
        {question.steps.map((step, index) => <li key={index}>{step}</li>)}
      </ol>
      <PrintAssets assets={question.assets} />
      <SheetDiagram question={question} />
      <PrintShotBox title="操作结果截图" />
    </section>
  );
}

function PrintIp({ question, number }: { question: IpTask; number: number }) {
  return (
    <section className="print-question print-operation">
      <PrintHeading number={number} score={question.score} kind="网络参数设置" />
      <div className="print-stem"><RichStem text={question.stem} /></div>
      <div className="print-table-wrap">
        <table className="print-ip-table">
          <thead>
            <tr><th>计算机</th><th>IP 地址</th><th>子网掩码</th><th>默认网关</th><th>DNS 服务器</th></tr>
          </thead>
          <tbody>
            {question.given.map((row) => (
              <tr key={row.name}>
                <td>{row.name}</td><td>{row.ip}</td><td>{row.mask}</td><td>{row.gateway}</td><td>{row.dns}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="print-fields">
        {question.fields.map((field) => (
          <div className="print-field" key={field.key}><span>{field.label}</span><i /></div>
        ))}
      </div>
    </section>
  );
}

function PrintHeading({ number, score, kind }: { number: number; score: number; kind: string }) {
  return (
    <h2 className="print-question-head">
      <span>{number}.</span>
      <span className="print-question-kind">{kind}</span>
      <span className="print-question-score">（{score} 分）</span>
    </h2>
  );
}

function PrintAssets({ assets }: { assets: { file: string; label: string; note?: string }[] }) {
  if (!assets.length) return null;
  return (
    <div className="print-assets">
      {assets.map((asset) => (
        <div className="print-asset" key={asset.file}>
          <strong>{asset.label}</strong>
          {asset.note ? <span>{asset.note}</span> : null}
        </div>
      ))}
    </div>
  );
}

function SheetDiagram({ question }: { question: SheetTask }) {
  const preview = SHEET_PREVIEWS[question.id];
  if (!preview) return null;
  return (
    <figure className="print-sheet-preview">
      <figcaption>素材表格预览 {preview.title ? `· ${preview.title}` : ''}</figcaption>
      <div className="print-table-wrap">
        <table className="sheet-grid" aria-label={`${question.assets[0]?.label ?? '表格'}预览`}>
          <thead>
            <tr>
              <th className="sheet-corner" aria-hidden="true" />
              {preview.columns.map((column) => <th key={column}>{column}</th>)}
            </tr>
          </thead>
          <tbody>
            {preview.rows.map((row, rowIndex) => (
              <tr key={row.number}>
                <th className="sheet-row-head" scope="row">{row.number}</th>
                {row.cells.map((cell, cellIndex) => rowIndex === 0 ? (
                  <th key={cellIndex}>{cell}</th>
                ) : (
                  <td key={cellIndex}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

function PrintWritingArea({ title, lines }: { title: string; lines: number }) {
  return (
    <div className="print-writing-area">
      <strong>{title}</strong>
      {Array.from({ length: lines }, (_, index) => <i key={index} />)}
    </div>
  );
}

function PrintShotBox({ title }: { title: string }) {
  return <div className="print-shot-box"><span>{title}粘贴处</span></div>;
}

function TheoryAnswers({ paper, questions }: { paper: Paper; questions: SingleChoice[] }) {
  const theoryName = paperParts(paper).theoryName;
  return (
    <>
      <section className="answer-sheet theory-answers">
        <header>
          <div className="paper-print-kicker">{paper.name}</div>
          <h2>{theoryName}参考答案</h2>
        </header>
        <table>
          <thead><tr><th scope="col">题号</th><th scope="col">选项</th><th scope="col">对应知识点</th></tr></thead>
          <tbody>
            {questions.map((question, index) => (
              <tr key={question.id}>
                <td>{index + 1}</td>
                <td>{String.fromCharCode(65 + question.answer)}</td>
                <td>{question.topic || '综合知识'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="theory-analysis" aria-labelledby="theory-analysis-title">
        <header>
          <h2 id="theory-analysis-title">{theoryName}答题解析</h2>
          <p>逐题列出正确答案、对应知识点与判断理由。</p>
        </header>
        {questions.map((question, index) => (
          <article className="theory-analysis-item" key={question.id}>
            <h3>
              {index + 1}. {String.fromCharCode(65 + question.answer)}
              <span>{question.topic || '综合知识'}</span>
            </h3>
            <p className="theory-analysis-answer"><strong>正确答案：</strong>{question.options[question.answer]}</p>
            <p>{question.explain}</p>
          </article>
        ))}
      </section>
    </>
  );
}

function OperationAnswers({ sections }: { sections: (Section & { numbered: { question: Question; number: number }[] })[] }) {
  const practiceName = (sections[0]?.name ?? '').replace(/^第.部分\s*/, '');
  return (
    <section className="operation-answers">
      <header className="operation-answers-head">
        <div className="paper-print-kicker">{practiceName}</div>
        <h2>操作题参考答案与解析</h2>
      </header>
      {sections.filter((section) => section.kind === 'practice').flatMap((section) =>
        section.numbered.map(({ question, number }) => (
          <AnswerOperation key={question.id} question={question} number={number} />
        ))
      )}
    </section>
  );
}

function AnswerOperation({ question, number }: { question: Question; number: number }) {
  if (question.type === 'single') return null;
  return (
    <section className="answer-operation">
      <header>
        <h3>{number}. {question.type === 'python' ? '程序设计' : question.type === 'sheet' ? '电子表格操作' : '网络参数设置'}</h3>
        <span>{question.score} 分{question.topic ? ` · ${question.topic}` : ''}</span>
      </header>
      {question.type === 'python' ? <PythonAnswer question={question} /> : null}
      {question.type === 'sheet' ? <SheetAnswer question={question} /> : null}
      {question.type === 'ip' ? <IpAnswer question={question} /> : null}
      <p className="answer-explain"><strong>答题解析：</strong>{question.explain}</p>
    </section>
  );
}

function PythonAnswer({ question }: { question: PythonTask }) {
  const blanks = question.blanks ?? [];
  const code = question.answer || question.program || '';
  return (
    <>
      {code ? <CodeEditor code={code} title="Python 3 · 参考程序" /> : null}
      {blanks.length ? (
        <table className="answer-blanks">
          <thead><tr><th>空</th><th>参考答案</th><th>分值</th></tr></thead>
          <tbody>
            {blanks.map((blank) => (
              <tr key={blank.label}><td>{blank.label}</td><td><code>{blank.answer}</code></td><td>{blank.score}</td></tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {question.demo?.length ? (
        <div className="answer-demo">
          <strong>运行示例</strong>
          {question.demo.map((demo, index) => (
            <div className="answer-demo-case" key={index}>
              <span>输入</span><code>{demo.stdin}</code>
              <span>输出</span><pre>{demo.expect}</pre>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}

function SheetAnswer({ question }: { question: SheetTask }) {
  return (
    <div className="answer-sheet-result">
      <strong>核对结果</strong>
      <p>{question.expected || '按操作步骤完成，表格画面应与素材数据和公式结果一致。'}</p>
    </div>
  );
}

function IpAnswer({ question }: { question: IpTask }) {
  return (
    <table className="answer-blanks answer-ip">
      <thead><tr><th>参数</th><th>参考答案</th><th>分值</th></tr></thead>
      <tbody>
        {question.answers.map((answer) => (
          <tr key={answer.key}>
            <td>{question.fields.find((field) => field.key === answer.key)?.label ?? answer.key}</td>
            <td><code>{answer.value}</code></td>
            <td>{answer.score}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function CodeEditor({ code, title }: { code: string; title: string }) {
  const clean = code.replace(/^(?:\r?\n)+/, '').replace(/(?:\r?\n)+$/, '');
  const lines = clean.split(/\r?\n/);
  return (
    <figure className="print-editor">
      <figcaption className="print-editor-bar">
        <span className="print-editor-dots" aria-hidden="true"><i /><i /><i /></span>
        <span>{title}</span>
        <span className="print-editor-env">Python 3</span>
      </figcaption>
      <pre>
        {lines.map((line, index) => (
          <span className="print-code-line" key={index}>
            <span className="print-line-no">{index + 1}</span>
            <code>{highlightPython(line) || ' '}</code>
          </span>
        ))}
      </pre>
    </figure>
  );
}

function highlightPython(line: string) {
  const pattern = /(#.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\b(False|None|True|and|as|break|continue|def|elif|else|for|from|if|import|in|is|not|or|pass|return|while)\b|\b(\d+(?:\.\d+)?)\b/g;
  const parts: React.ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(line))) {
    if (match.index > last) parts.push(line.slice(last, match.index));
    const value = match[0];
    const cls = match[1] ? 'py-comment' : match[2] ? 'py-string' : match[3] ? 'py-keyword' : 'py-number';
    parts.push(<span className={cls} key={`${match.index}-${value}`}>{value}</span>);
    last = match.index + value.length;
  }
  if (last < line.length) parts.push(line.slice(last));
  return parts;
}

function RichStem({ text }: { text: string }) {
  const clean = (value: string) => value.replace(/^(?:\r?\n)+/, '').replace(/(?:\r?\n)+$/, '');
  return (
    <>
      {text.split('```').map((part, index) =>
        index % 2 === 1 ? (
          <pre className="print-code" key={index}>{clean(part)}</pre>
        ) : (
          <span key={index}>{part}</span>
        )
      )}
    </>
  );
}

function KnowledgeSummary({ chapters, source, title, intro }: { chapters: KnowledgeChapter[]; source: string; title: string; intro: string }) {
  return (
    <main className="sheet print-shell">
      <PrintToolbar title={title} />
      <article className="print-document knowledge-document">
        <header className="knowledge-head">
          <div className="paper-print-kicker">{EXAM_NAME}</div>
          <h1>{title}</h1>
          <p className="knowledge-source">{source}</p>
          <p>{intro}</p>
        </header>
        {chapters.map((chapter, index) => (
          <section className="knowledge-chapter" key={chapter.id} aria-labelledby={`chapter-${chapter.id}`}>
            <header className="knowledge-chapter-head">
              <h2 id={`chapter-${chapter.id}`}>{CHAPTER_NUMBERS[index] || String(index + 1)}、{chapter.title}</h2>
              <p>{chapter.summary}</p>
            </header>
            {chapter.blocks.map((block) => <KnowledgeContent key={block.title} block={block} />)}
          </section>
        ))}
      </article>
    </main>
  );
}

function KnowledgeContent({ block }: { block: KnowledgeBlock }) {
  return (
    <section className="knowledge-block">
      <h3>{block.title}</h3>
      {block.diagram ? (
        <figure className="knowledge-diagram">
          <figcaption>结构示意</figcaption>
          <pre>{block.diagram}</pre>
        </figure>
      ) : null}
      {block.concepts?.length ? <KnowledgeList title="核心概念" items={block.concepts} /> : null}
      {block.points?.length ? <KnowledgeList title="复习要点" items={block.points} /> : null}
      {block.pitfalls?.length ? <KnowledgeList title="易错点" items={block.pitfalls} warning /> : null}
      {block.examples?.map((example) => (
        <figure className="knowledge-example" key={example.title}>
          <figcaption>{example.title}</figcaption>
          <pre>{example.code}</pre>
          {example.note ? <p>{example.note}</p> : null}
        </figure>
      ))}
      {block.table ? (
        <div className="knowledge-table-wrap">
          <table>
            <thead><tr>{block.table.headers.map((header) => <th scope="col" key={header}>{header}</th>)}</tr></thead>
            <tbody>{block.table.rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}><KnowledgeText text={cell} /></td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

function KnowledgeText({ text }: { text: string }) {
  return <>
    {text.split(/(`[^`]+`|<b>[\s\S]*?<\/b>|<u>[\s\S]*?<\/u>)/g).map((part, index) => {
      if (part.startsWith('`') && part.endsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
      if (part.startsWith('<b>')) return <b key={index}>{part.slice(3, -4)}</b>;
      if (part.startsWith('<u>')) return <u key={index}>{part.slice(3, -4)}</u>;
      return <span key={index}>{part}</span>;
    })}
  </>;
}

function KnowledgeList({ title, items, warning = false }: { title: string; items: string[]; warning?: boolean }) {
  return (
    <div className={warning ? 'knowledge-points knowledge-points--warning' : 'knowledge-points'}>
      <h4>{title}</h4>
      <ul>{items.map((item) => <li key={item}><KnowledgeText text={item} /></li>)}</ul>
    </div>
  );
}
