import Phaser from 'phaser';
import { C } from '../engine/constants';
import { loadFont } from '../look/fonts';
import { SpecClock } from '../testing/spec-clock';
import { OpenQuestion, QuestionPanel } from './question-panel';

const OPTION_LIMIT = 200;
const QUESTION_LIMIT = 1000;
const TIME_CARD_BOTTOM = 125;
const EN = 'The writer treats one small cause as the only reason people moved, and leaves out jobs, schools and family, although the same report describes each of them in detail before it reaches its conclusion about the town.';
const VI = 'Người viết xem một nguyên nhân nhỏ là lý do duy nhất khiến mọi người chuyển đi, và bỏ qua việc làm, trường học cùng gia đình, dù chính bài báo ấy đã mô tả rất rõ từng lý do trước khi đi đến kết luận về thị trấn này.';
const cut = (text: string, length: number): string => text.repeat(Math.ceil(length / text.length)).slice(0, length).trim();
const four = (text: string, length: number): string[] => ['A ', 'B ', 'C ', 'D '].map(p => cut(p + text, length));

const OPTIONS: Record<string, string[]> = {
  words: ['Improve', 'Impair', 'Import', 'Imply'],
  'one long': ['Improve', 'Impair', cut(EN, OPTION_LIMIT), 'Imply'],
  'two long of three': [cut(EN, OPTION_LIMIT), cut(VI, OPTION_LIMIT), 'Yes'],
  '75 each': four(EN, 75),
  '200 each': four(EN, OPTION_LIMIT),
  '200 each, Vietnamese': four(VI, OPTION_LIMIT),
  '200 each, capitals': four(EN.toUpperCase(), OPTION_LIMIT),
  '200 wide letters each, no spaces': ['W', 'M', 'm', 'i'].map(c => c.repeat(OPTION_LIMIT)),
  'line breaks': ['one\ntwo\nthree\nfour\nfive\nsix', 'b', 'c', 'd'],
  'two options': ['True', cut(EN, OPTION_LIMIT)],
};
const QUESTIONS: Record<string, string> = {
  short: 'Which word means “to make something better”?',
  '300 long': cut(EN, 300),
  'at the limit': cut(EN, QUESTION_LIMIT),
};

const plain = (text: string): string => text.replace(/\s+/g, '');

describe('question panel with long text', () => {
  let game: Phaser.Game;
  let scene: Phaser.Scene;
  let panel: QuestionPanel;
  const clock = new SpecClock();

  beforeAll(async () => {
    await loadFont();
    const loaded = [...(document.fonts as unknown as Iterable<FontFace>)].filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, ''));
    expect(loaded).toContain(C.ui.font.family);
    expect(loaded.filter(f => f === C.ui.read.family).length).toBeGreaterThanOrEqual(3);
    game = new Phaser.Game({ type: Phaser.HEADLESS, width: 1280, height: 720, audio: { noAudio: true }, banner: false, scene: { key: 'panel' } });
    await clock.take(game);
    scene = game.scene.getScene('panel');
    panel = new QuestionPanel(scene, () => undefined);
  });

  afterAll(async () => { await clock.destroy(game); });
  afterEach(() => panel.close());

  const open = (options: string[], content: string): OpenQuestion => {
    panel.show({ seq: 0, content, options }, 0);
    return (panel as unknown as { open: OpenQuestion }).open;
  };
  const readIn = (list: Phaser.GameObjects.GameObject[]): Phaser.GameObjects.Text =>
    list.find((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.style.fontFamily === C.ui.read.stack)!;
  const captionOf = (card: Phaser.GameObjects.Container): Phaser.GameObjects.Text => readIn(card.list);
  const questionOf = (q: OpenQuestion): Phaser.GameObjects.Text => readIn(q.container.list);

  for (const [optionsName, options] of Object.entries(OPTIONS)) {
    for (const [questionName, content] of Object.entries(QUESTIONS)) {
      it(`${optionsName}, question ${questionName}: nothing cut, equal boxes, one letter size, nothing over anything`, () => {
        const q = open(options, content);
        const captions = q.cards.map(captionOf);

        captions.forEach((caption, i) => expect(plain(caption.getWrappedText().join(''))).toBe(plain(options[i])));
        expect(plain(questionOf(q).getWrappedText().join(''))).toBe(plain(content));

        expect(new Set(q.cards.map(c => `${c.width}x${c.height}`)).size).toBe(1);
        expect(new Set(captions.map(c => c.style.fontSize)).size).toBe(1);

        q.cards.forEach((card, i) => {
          const caption = captions[i];
          expect(caption.y - caption.height / 2).toBeGreaterThanOrEqual(-card.height / 2);
          expect(caption.y + caption.height / 2).toBeLessThanOrEqual(card.height / 2);
          expect(caption.x + caption.width).toBeLessThanOrEqual(card.width / 2 - C.ui.line);
        });
        const text = questionOf(q);
        expect(text.y - text.height / 2).toBeGreaterThan(q.boardTop);
        expect(text.y + text.height / 2).toBeLessThan(q.boardBottom - C.ui.card.lip);
        expect(text.x).toBeGreaterThan(q.ring.x + q.ring.r);
        expect(text.x + text.width).toBeLessThan(q.boardRight);

        const boxes = q.cards.map(c => new Phaser.Geom.Rectangle(c.x - c.width / 2, c.y - c.height / 2, c.width, c.height));
        boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => expect(Phaser.Geom.Intersects.RectangleToRectangle(a, b)).toBeFalse()));
        const [top, bottom, left, right] = [Math.min(...boxes.map(b => b.top)), Math.max(...boxes.map(b => b.bottom)), Math.min(...boxes.map(b => b.left)), Math.max(...boxes.map(b => b.right))];
        expect(top).toBeGreaterThan(q.boardBottom);
        expect(left).toBeGreaterThanOrEqual(C.ui.pad);
        expect(right).toBeLessThanOrEqual(C.ui.stage.w - C.ui.pad);
        expect(bottom).toBeLessThanOrEqual(q.wide ? C.ui.cards.wideBottom + 0.5 : C.ui.cards.sideBottom);
        if (!q.wide) {
          expect(top).toBeGreaterThanOrEqual(TIME_CARD_BOTTOM);
          expect(Math.max(...boxes.filter((_, i) => i % 2 === 0).map(b => b.right))).withContext('the kart between the columns').toBeLessThanOrEqual(C.ui.stage.w / 2 - 110);
        }
      });
    }
  }

  it('gives short answers the first step: big letters at the sides, the kart in view', () => {
    const q = open(OPTIONS['words'], QUESTIONS['short']);
    const [first] = C.ui.cards.side;
    expect(q.wide).toBeFalse();
    expect(captionOf(q.cards[0]).style.fontSize).toBe(`${first.text}px`);
    expect(questionOf(q).style.fontSize).toBe(`${first.question}px`);
    expect([q.cards[0].width, q.cards[0].height]).toEqual([first.w, first.h]);
  });

  it('keeps four answers of 200 letters at the sides of the kart, no letter under 13 px', () => {
    for (const options of [OPTIONS['200 each'], OPTIONS['200 each, Vietnamese']]) {
      const q = open(options, QUESTIONS['short']);
      expect(q.wide).toBeFalse();
      expect(parseFloat(String(captionOf(q.cards[0]).style.fontSize))).toBeGreaterThanOrEqual(13);
      panel.close();
    }
  });

  it('never shaves the foot off a letter, at any size', () => {
    for (const length of [20, 75, 120, 200]) {
      for (const content of [cut('gypqj gộp ỹ ', 60), cut('gypqj gộp ỹ ', 300), cut('gypqj gộp ỹ ', QUESTION_LIMIT)]) {
        const q = open(four('gypqj gộp ỹ ', length), content);
        for (const text of [questionOf(q), ...q.cards.map(captionOf)]) {
          const { width, height } = text.canvas;
          const lastRow = text.context.getImageData(0, height - 1, width, 1).data;
          // Colour, not alpha alone: Phaser may reuse another game's opaque black canvas.
          const inked = lastRow.some((alpha, k) => k % 4 === 3 && alpha > 40 && lastRow[k - 3] + lastRow[k - 2] + lastRow[k - 1] > 40);
          expect(inked).withContext(`${text.style.fontSize}, ${length}`).toBeFalse();
        }
        panel.close();
      }
    }
  });

  it('keeps every answer whole even when a question three times its limit cannot fit', () => {
    const options = ['W', 'M', 'W', 'M'].map(c => c.repeat(OPTION_LIMIT));
    const q = open(options, 'W'.repeat(3 * QUESTION_LIMIT));
    q.cards.forEach((card, i) => expect(captionOf(card).getWrappedText().join('')).toBe(options[i]));
    expect(q.boardTop).toBeGreaterThanOrEqual(C.ui.cards.wideTop);
    expect(questionOf(q).text.endsWith('…')).toBeTrue();
  });
});
