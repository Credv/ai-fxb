import type { Paper, Question, SingleChoice } from '../lib/types';

// Python 专项训练（一）：只练 Python，考点照 2025 年公开的福建高二合格性模拟卷里出现过的 Python 题型——
// 常量与变量名、赋值语句、// % ** 三种运算、类型转换、print 的逗号与 end、if…elif…else、
// for/range 的起点终点步长、while 计数、流程图结构判别、算法特征。题干、数据与答案全部另编。
// 每道程序题写进卷面的输出都用 CPython 3.13 按卷面输入实跑核对过。

const THEORY: SingleChoice[] = [
  {
    id: 'py-01',
    type: 'single',
    score: 2,
    topic: '常量与变量',
    stem: '下列 Python 写法中，不属于常量的是（　）',
    options: ['True', '3.14', '"3.14"', 'score'],
    answer: 3,
    explain:
      'D。常量就是写死在程序里、不需要先赋值就能用的值：True 是布尔值，3.14 是小数，"3.14" 带引号是字符串。score 没有引号，它是一个名字，必须先 a=… 这样赋值给它存过值，程序才认得它，直接写会报「未定义」，所以它不是常量。',
  },
  {
    id: 'py-02',
    type: 'single',
    score: 2,
    topic: '变量的命名',
    stem: '下列不能作为 Python 变量名的是（　）',
    options: ['_total', 'total2', '2total', 'Total'],
    answer: 2,
    explain:
      'C。变量名只能用字母、数字和下划线，而且不能以数字开头，2total 一开头就是数字，程序会把它当成一个数后面跟着字母而出错。_total 以下划线开头是允许的，total2 数字可以放在后面，Total 也合法——只是 Python 分大小写，Total 和 total 是两个不同的变量。',
  },
  {
    id: 'py-03',
    type: 'single',
    score: 2,
    topic: '赋值语句',
    stem: '在 Python 中，以下属于正确的赋值语句的是（　）',
    options: ['a==1', '1=a', '_a1=1', 'if=1'],
    answer: 2,
    explain:
      'C。赋值用单个等号，左边放名字、右边放值，_a1=1 就是把 1 存进 _a1。a==1 是两个等号，那是在比较、结果是 True 或 False，并不保存任何值；1=a 把名字和值放反了；if 是语言自带的关键字，不能拿来当名字。关键字那一类还有 while、for、print 之外的 and、or、not 等，都不能作变量名。',
  },
  {
    id: 'py-04',
    type: 'single',
    score: 2,
    topic: '整除运算',
    stem: '在 Python 中，表达式 17//5 的值是（　）',
    options: ['3', '3.4', '2', '4'],
    answer: 0,
    explain:
      'A。// 是整除，只保留商的整数部分：17÷5 商 3 余 2，所以结果是 3，小数部分直接舍掉而不是四舍五入。想要 3.4 得写 17/5，一个斜杠是普通除法。',
  },
  {
    id: 'py-05',
    type: 'single',
    score: 2,
    topic: '取余运算',
    stem: '在 Python 中，表达式 17%5 的值是（　）',
    options: ['3', '2', '12', '3.4'],
    answer: 1,
    explain:
      'B。% 取的是余数，17÷5＝3 余 2，所以得 2；3 是商，别和 // 混。判断一个数能不能被 5 整除，就看 n%5 是不是 0，这是 % 最常见的用法。',
  },
  {
    id: 'py-06',
    type: 'single',
    score: 2,
    topic: '乘方运算',
    stem: '在 Python 中，表达式 2**5 的值是（　）',
    options: ['10', '25', '32', '7'],
    answer: 2,
    explain:
      'C。** 是乘方，2**5 表示 2 自乘 5 次，即 2×2×2×2×2＝32。它不是 2×5＝10，也不是 2 后面接一个 5。写成 2*5 才是相乘。',
  },
  {
    id: 'py-07',
    type: 'single',
    score: 2,
    topic: '运算顺序',
    stem: '在 Python 中，表达式 358//100%10 的计算结果是（　）',
    options: ['3', '5', '8', '0'],
    answer: 0,
    explain:
      'A。// 和 % 优先级相同，从左往右算：先 358//100＝3（358 里有 3 个 100），再 3%10＝3（3 除以 10 商 0 余 3）。这类连着写的式子常用来摘一个整数某一位上的数字，例如 358//10%10 得 5，就是十位上的数。',
  },
  {
    id: 'py-08',
    type: 'single',
    score: 2,
    topic: '字符串与整数相乘',
    stem: '在 Python 中，表达式 "ab"*3 的计算结果是（　）',
    options: ['ababab', 'ab3', 'ab*3', '程序出错'],
    answer: 0,
    explain:
      'A。字符串乘一个整数，是把这段内容整段重复那么多次，"ab" 重复 3 次得 ababab，结果仍然是字符串。它不是把 3 拼在后面（那是 "ab"+"3"），也不能拿字符串去乘字符串。',
  },
  {
    id: 'py-09',
    type: 'single',
    score: 2,
    topic: '类型不匹配',
    stem: '运行 print("3"+5)，结果是（　）',
    options: ['35', '8', '"35"', '程序出错'],
    answer: 3,
    explain:
      'D。+ 两边一个是字符串、一个是整数，Python 不会自动把 5 变成 "5"，当场报类型错误。要拼接就先转文字：print("3"+str(5)) 输出 35；要相加就先转数字：print(int("3")+5) 输出 8。',
  },
  {
    id: 'py-10',
    type: 'single',
    score: 2,
    topic: '类型转换',
    stem: '下列选项中，正确的是（　）',
    options: [
      'int("3.5") 得到 3.5',
      'float("3")+1 得到 4.0',
      'str(3)+1 得到 31',
      'int("abc") 得到 0',
    ],
    answer: 1,
    explain:
      'B。float("3") 是 3.0，再加整数 1，结果按小数写成 4.0。其余三项都会出错：int() 只认整数形式的字符串，"3.5" 带小数点转不了（要写 float("3.5")）；str(3) 是字符串 "3"，和 1 相加还是类型不符；"abc" 里一个数字都没有，转不成整数也不会退让成 0。',
  },
  {
    id: 'py-11',
    type: 'single',
    score: 2,
    topic: 'input 的返回值',
    stem: '执行 a=input()，从键盘输入 20 之后，a 里保存的是（　）',
    options: ['整数 20', '小数 20.0', '字符串 "20"', '什么也不保存'],
    answer: 2,
    explain:
      'C。input() 不论你敲的是什么，都按一串字符保存，输入 20 存进去的是 "20" 这两个字符，长度是 2。所以拿它做算术要先转换：int(input()) 取整数，float(input()) 取小数，这是最容易被漏掉的一步。',
  },
  {
    id: 'py-12',
    type: 'single',
    score: 2,
    topic: 'print 的逗号',
    stem: '运行 print(1,2,3)，输出的是（　）',
    options: ['123', '1 2 3', '6', '(1, 2, 3)'],
    answer: 1,
    explain:
      'B。print 里用逗号把几项分开，输出时每项之间自动补一个空格，所以看到 1 2 3。想连着不留空格要写 print("123") 或 print(1,2,3,sep="")；想让它算出 6 得写 print(1+2+3)，逗号是分开列几项，不是相加。',
  },
  {
    id: 'py-13',
    type: 'single',
    score: 2,
    topic: 'print 的 end',
    stem: '运行下面的程序，输出的结果是（　）\n```\nprint("*", end="")\nprint("*", end="")\nprint("*")\n```',
    options: [
      '***（三个星号在同一行）',
      '三行，每行一个星号',
      '* * *（星号之间各有一个空格）',
      '**（只有两个星号）',
    ],
    answer: 0,
    explain:
      'A。print 输出完默认自己换一行，end="" 就是让它输出完不换行，后一次的内容紧接在同一行写下去。前两句都不换行，第三句正常换行，于是三颗 * 连成一行 ***。要星号之间留空格得写 end=" "（引号里一个空格），那是另一种结果。',
  },
  {
    id: 'py-14',
    type: 'single',
    score: 2,
    topic: '表达式与代数式',
    stem: 'Python 表达式 a**2+3*b/c+d 对应的数学代数式是（　）',
    options: [
      'a² + 3b/c + d',
      'a² + 3b/(c+d)',
      '(a² + 3b)/c + d',
      '2a + 3b/c + d',
    ],
    answer: 0,
    explain:
      'A。a**2 是 a 的平方，不是 2a；乘除同级从左往右，3*b/c 先算 3×b 再除以 c，也就是 3b/c；加号把整式断成三段，所以 d 是单独加在后面的，c 和 d 并不一起做分母——要让 c+d 当分母必须写成 /(c+d)。除号右边的括号、乘方的 ** 是 Python 写法改动的地方，其余顺序与代数式一致。',
  },
  {
    id: 'py-15',
    type: 'single',
    score: 2,
    topic: '关系表达式',
    stem: '与关系表达式 x==0 等价的表达式是（　）',
    options: ['x=0', 'not x', 'x', 'x!=1'],
    answer: 1,
    explain:
      'B。x 是数值时，0 会被当成「假」，非 0 当成「真」，not x 正好把这条规则反过来：x 为 0 时 not x 为 True，x 不为 0 时为 False，与 x==0 的真假完全一致。x=0 是赋值不是比较；x 本身与 x==0 真假相反；x!=1 判断的是 1，与 0 无关。',
  },
  {
    id: 'py-16',
    type: 'single',
    score: 2,
    topic: '链式比较',
    stem: '程序里写了 60<=s<90，它表示的是（　）',
    options: [
      's 不小于 60 且小于 90',
      's 大于 60 且不超过 90',
      's 不小于 60 或小于 90',
      's 不小于 60 且不大于 90',
    ],
    answer: 0,
    explain:
      'A。连着写两个比较，相当于把它们用 and 串起来：60<=s<90 就是 60<=s and s<90，60 这一头带等号算得进，90 那一头不带等号算不进。写成 or 的话只要满足一边就成立，范围会放大到全部数，和原式不同。',
  },
  {
    id: 'py-17',
    type: 'single',
    score: 2,
    topic: '分支结构·and',
    stem: '运行下面的程序，输入 90 后输出的结果是（　）\n```\na = int(input())\nif a >= 60 and a < 90:\n    print("及格")\nelse:\n    print("其他")\n```',
    options: ['及格', '其他', '60', '90'],
    answer: 1,
    explain:
      'B。and 要两边都成立才算成立：90>=60 是真的，90<90 是假的（90 不小于自己），一假则全假，于是走 else 输出 其他。要是把条件写成 60<=a<=90，输入 90 就会输出 及格——差的就是那个等号。',
  },
  {
    id: 'py-18',
    type: 'single',
    score: 2,
    topic: '循环结构·while',
    stem: '运行下面的程序，输出的结果是（　）\n```\ns = 0\nn = 1\nwhile n <= 4:\n    s = s + n\n    n = n + 1\nprint(s)\n```',
    options: ['4', '10', '15', '0'],
    answer: 1,
    explain:
      'B。循环条件是 n<=4，n 每轮加 1，所以依次执行 4 轮：s 先加 1、再加 2、再加 3、再加 4，得 10；加完第 4 轮后 n 变成 5，条件不成立就退出循环，第 5 个数不再累加。最容易错在把 n<=4 当成 n<4（少加一个 4，得 6）或者忘了循环体里 n=n+1 会让 n 先进 s 还是后变。',
  },
  {
    id: 'py-19',
    type: 'single',
    score: 2,
    topic: '流程图结构判别',
    stem: '流程图里有一个菱形判断框，满足条件时顺着带箭头的线返回到前面的处理框再做一遍，不满足条件时才往下走。这一段流程属于（　）',
    options: ['循环结构', '分支结构', '顺序结构', '并列结构'],
    answer: 0,
    explain:
      'A。判别的关键是有没有回头：箭头折回去重复执行同一段，才是循环结构；分支（选择）结构是判断完二选一继续往下，不会回头；顺序结构从上没有判断框，一步一步直着走。看到菱形框先别急着选分支，先找有没有返回的箭头。',
  },
  {
    id: 'py-20',
    type: 'single',
    score: 2,
    topic: '算法的特征',
    stem: '一个算法必须在执行有限步之后结束，不能无限地运行下去。这一要求属于算法特征中的（　）',
    options: ['有穷性', '确定性', '可行性', '有输出'],
    answer: 0,
    explain:
      'A。有穷性说的就是步骤有限、能在有限时间内停下；确定性指每一步做什么写得明明白白，不两可；可行性指每一步都能靠已有的操作做到；有输出指至少要给出一个结果。题目强调「有限步之后结束」，指的是有穷性。写程序时循环少了退出条件就会破坏这一条，程序卡住不返回。',
  },
];

const PRACTICE: Question[] = [
  {
    id: 'py-21',
    type: 'python',
    score: 10,
    topic: 'print 的逗号与运算',
    stem: '下面的程序不需要输入，把它的三行输出依次填在相应的空内。注意 print 里用逗号分开几项时，各项之间会空一个格。',
    program: 'a = 12\nb = 5\nprint(a + b)\nprint(a, b)\nprint(a - b, a * b)\n',
    blanks: [
      { label: '第一行', answer: '17', probe: { stdin: '', line: 0 }, score: 3 },
      { label: '第二行', answer: '12 5', probe: { stdin: '', line: 1 }, score: 3 },
      { label: '第三行', answer: '7 60', probe: { stdin: '', line: 2 }, score: 4 },
    ],
    demo: [{ stdin: '', expect: '17\n12 5\n7 60' }],
    explain:
      '第一句只列了一个算式 a+b，12+5＝17，输出 17。第二句用逗号把 a、b 两个值分开列出，中间自动空一格，所以是 12 5，不是 125——逗号是「分开列几项」，不是把它们并起来。第三句同样用逗号分开两个算式，a-b＝7、a*b＝60，输出 7 60。三行都只输出算式的值，不会把 a= 之类的文字带出来，因为程序里没有写过这些文字。',
  },
  {
    id: 'py-22',
    type: 'python',
    score: 10,
    topic: 'input 的类型转换',
    stem: '下面的程序运行时输入「12」，把程序输出的三行依次填在相应的空内。',
    program: 'x = input()\nprint(int(x) * 2)\nprint(x * 2)\nprint(len(x))\n',
    blanks: [
      { label: '第一行', answer: '24', probe: { stdin: '12', line: 0 }, score: 3 },
      { label: '第二行', answer: '1212', probe: { stdin: '12', line: 1 }, score: 4 },
      { label: '第三行', answer: '2', probe: { stdin: '12', line: 2 }, score: 3 },
    ],
    demo: [{ stdin: '12', expect: '24\n1212\n2' }],
    explain:
      'input() 把敲进去的 12 按一串字符保存，x 里是字符串 "12"，所以第三行 len(x) 数出两个字符得 2，而不是数出 12 有多大。第一句先 int(x) 把它转成整数 12，再乘 2 得 24；第二句没有转换，直接拿字符串 "12" 乘 2，那是把这段内容重复两遍，得 1212。同一个 x，转不转数字，前两行结果完全不同——这一题考的就是这一步。',
  },
  {
    id: 'py-23',
    type: 'python',
    score: 10,
    topic: '分支结构·if…elif…else',
    stem: '输入一个整数，按下面的规则输出结论：不小于 100 输出 big，大于 10 但小于 100 输出 mid，其余输出 small。把程序补充完整，每个空只填一处内容。程序只输出结论，不输出其他文字。',
    program: 'n = int(input())\nif ____:\n    print("big")\n____ n > 10:\n    print("mid")\nelse:\n    print("small")\n',
    blanks: [
      { label: '第 1 空', answer: 'n >= 100', alts: ['100 <= n'], code: true, score: 5 },
      { label: '第 2 空', answer: 'elif', code: true, score: 5 },
    ],
    answer: 'n = int(input())\nif n >= 100:\n    print("big")\nelif n > 10:\n    print("mid")\nelse:\n    print("small")\n',
    demo: [
      { stdin: '150', expect: 'big' },
      { stdin: '50', expect: 'mid' },
      { stdin: '5', expect: 'small' },
      { stdin: '100', expect: 'big' },
      { stdin: '10', expect: 'small' },
    ],
    explain:
      '第 1 空填 n >= 100：100 本身算 big，必须带等号，写成 n > 100 时输入 100 会漏到下一档。写成 100 <= n 一样对，只是把常量挪到左边。第 2 空只能填关键字 elif：else 后面不能带条件，直接写 else n > 10 程序当场报错；单独再写一个 if 虽然也能跑，但两句 if 各判各的，输入 150 会先输出 big 再输出 mid，多出一行。三条判断从上往下依次拦人：输入 100 时第一条成立，输出 big；输入 50 时第一条不成立、第二条 50>10 成立，输出 mid；输入 10 时两条都不成立（10>10 是假），落到 else 输出 small。',
  },
  {
    id: 'py-24',
    type: 'python',
    score: 10,
    topic: '循环结构·for 与 range',
    stem: '下面的程序要把 1、3、5、7 这四个数加起来，再输出它们的和。把程序补充完整，每个空只填一处内容。',
    program: 's = 0\nfor i in range(1, ____, 2):\n    s = s + i\nprint(____)\n',
    blanks: [
      { label: '第 1 空', answer: '9', alts: ['8'], code: true, score: 5 },
      { label: '第 2 空', answer: 's', code: true, score: 5 },
    ],
    answer: 's = 0\nfor i in range(1, 9, 2):\n    s = s + i\nprint(s)\n',
    demo: [{ stdin: '', expect: '16' }],
    explain:
      'range(1, 上界, 2) 从 1 起每次加 2，依次给出 1、3、5、7……，而上界那个数本身取不到。要正好拿到这四个数，上界只要大于 7 又不大于 9：填 9 给出 1、3、5、7，填 8 也一样；填 7 少了最后一个数，填 10 会多出一个 9。累加的结果一直存在 s 里，所以第二空输出 s，得 1+3+5+7＝16；写成 print(i) 只会输出最后一轮的 7，写成 print(0) 之类更是把初值当结果。range 三个数的顺序是「起点、上界、步长」，步长漏掉就变成 1、2、3、4…连着加，和不止 16。',
  },
  {
    id: 'py-25',
    type: 'python',
    score: 10,
    topic: '循环结构·while 与整除',
    stem: '下面的程序每轮把 n 折成一半（// 只留整数部分）并把次数 c 加 1，直到 n 变成 0 才输出 c。把三种输入对应的输出填在相应的空内。',
    program: 'n = int(input())\nc = 0\nwhile n > 0:\n    n = n // 2\n    c = c + 1\nprint(c)\n',
    blanks: [
      { label: '输入 20', answer: '5', probe: { stdin: '20', line: 0 }, score: 4 },
      { label: '输入 5', answer: '3', probe: { stdin: '5', line: 0 }, score: 3 },
      { label: '输入 0', answer: '0', probe: { stdin: '0', line: 0 }, score: 3 },
    ],
    demo: [
      { stdin: '20', expect: '5' },
      { stdin: '5', expect: '3' },
      { stdin: '0', expect: '0' },
      { stdin: '1', expect: '1' },
    ],
    explain:
      '输入 20 时，n 依次变成 10、5、2、1、0，每变一次 c 加 1，一共 5 轮，输出 5。输入 5 时只有 5→2→1→0 三轮，输出 3；注意 5//2 只保留整数部分得 2，不是 2.5，小数留着会让轮数算错。输入 0 时一进循环就先判 n>0，条件不成立，循环体一次也不执行，c 保持开头的 0，输出 0——这是 while 的特点：先看条件再做事，一上来就不满足就一遍都不做。',
  },
  {
    id: 'py-26',
    type: 'python',
    score: 10,
    topic: '程序编写·累计与统计',
    stem: '输入若干名同学的成绩，每个成绩占一行，最后输入 -1 表示结束，-1 不算成绩，-1 之前至少输入一个成绩。第一行输出人数，第二行输出平均分（保留 1 位小数），第三行输出最高分。程序只输出这三行，不输出其他文字。',
    requirements: [
      '一行读入一个成绩，读到 -1 就停止读入。',
      '把读到的成绩依次放进一个列表。',
      '第一行输出人数，第二行输出平均分并保留 1 位小数，第三行输出最高分。',
      '程序只输出结果，不输出其他文字。',
    ],
    starter: '',
    answer: 'scores = []\nline = input()\nwhile line != "-1":\n    scores.append(int(line))\n    line = input()\nprint(len(scores))\nprint("%.1f" % (sum(scores) / len(scores)))\nprint(max(scores))\n',
    demo: [
      { stdin: '88\n95\n72\n-1', expect: '3\n85.0\n95' },
      { stdin: '60\n-1', expect: '1\n60.0\n60' },
      { stdin: '90\n80\n-1', expect: '2\n85.0\n90' },
    ],
    explain:
      '事先不知道有几个人，所以边读边收：先读一行，只要不是 -1 就用 scores.append(int(line)) 把它转成整数放进列表，再读下一行，读到 -1 时 while 条件不成立自然退出（用 for 配 break 也一样能写）。-1 本身不进列表，人数才等于 len(scores)。三行输出各有分工：人数用 len(scores)，平均分是 sum(scores)/len(scores)，用 "%.1f" 转成保留 1 位小数的写法，最高分用 max(scores)。输入 88、95、72 时和为 255、共 3 人，255÷3＝85，仍要写成 85.0，小数那一位不能省；只有 60 一个人时平均就是它自己，最高分也还是 60。写完先在页内运行一遍，把卷面给的三组数据都试到对，再截图记入答卷。',
  },
];

const paper: Paper = {
  id: 'py1',
  name: 'Python 专项训练（一）',
  subtitle: '普通高中学业水平合格性考试 · 信息技术 · Python 基础专项 · 满分 100 分 · 建议时长 45 分钟',
  minutes: 45,
  fullMark: 100,
  notice: [
    '作答前请在考生信息处填写姓名并选择班级，两处齐备后方可开始作答；考号选填，供教师核对答卷。',
    '本卷只练 Python，分两部分：第一部分 20 题共 40 分，第二部分 6 题共 60 分，满分 100 分，建议 45 分钟内完成。时间结束系统自动收卷。',
    '第一部分为单项选择题，每题 2 分，四个选项中只有一个符合题意。带程序段的题目，程序就印在题干里。',
    '第二部分共 6 题，每题 10 分：三题读程序写结果、两题把程序补充完整、一题独立编写。前两类的空填完当场给分。',
    '读程序写结果时，把屏幕上出现的内容原样填进空里，空格里几项之间那一格也要算在内；卷面上没让输出的文字，答案里不要写。',
    '把程序补充完整时，一个空只填一处内容，不要把整句抄进空里。',
    '每道程序题下面都有「运行程序」：填完空或写完程序点一下就能看到结果，运行时输入按题面给出的内容填写。页内运行只用来核对，成绩以机房环境为准。',
    '程序编写题先在页内把三组测试数据都跑对，再把程序与运行结果一并截图记入答卷，本题由教师评定。',
    '本卷为专项练习卷，不等同于任何一年正式考试的试题。正式考试为全省统一机房环境，软件版本以考点当场为准。',
  ],
  sections: [
    {
      id: 'py1-theory',
      name: '第一部分 基础选择',
      kind: 'theory',
      instruction: '下列各题只有一个正确答案，在对应选项上点击选择。每题 2 分，共 40 分。',
      questions: THEORY,
    },
    {
      id: 'py1-practice',
      name: '第二部分 程序题',
      kind: 'practice',
      instruction: '本部分共 6 题，每题 10 分。读程序写结果把屏幕上的内容填在相应的空内；程序补全每空只填一处内容；程序编写题只输出题目要求的内容。',
      questions: PRACTICE,
    },
  ],
  source:
    '本卷是 Python 专项练习卷，考点照 2025 年公开的福建省高二学业水平合格性模拟卷（学科网公开卷面）里出现过的 Python 题型挑选：常量与变量名、赋值语句、整除取余乘方、类型转换、print 的逗号与 end、关系表达式与链式比较、if…elif…else、for/range 的起点上界步长、while 计数、流程图结构判别、算法特征。题干、数据与答案全部另行编写，与该卷题目不重复；机房环境为 Python 3.4，本卷所有题目只用 3.4 就已支持的写法，不涉及新版本才有的语法。程序题卷面写定的输出结果已用 Python 3.13 按卷面给的输入逐个实跑核对。',
};

export const PY_DRILL: Paper = paper;
