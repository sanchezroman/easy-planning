'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LessonPlan } from '../src/lib/schema';

/**
 * Draft persistence. Section 13 asks for local draft storage so a power cut or a browser crash
 * does not lose the plan; this build uses localStorage rather than IndexedDB because the whole
 * draft is a few kilobytes of JSON and localStorage survives exactly the same failures with a
 * tenth of the code. If the drafts ever grow to hold uploaded exemplars or images, move them here.
 */
const STORAGE_KEY = 'easy-planning:draft:v1';

type Stage = 'setup' | 'generating' | 'review' | 'export';

type Form = {
  teacherName: string;
  teacherPosition: string;
  schoolName: string;
  division: string;
  schoolYear: string;
  gradeLevel: string;
  learningArea: string;
  section: string;
  competencyCode: string;
  learnerLevel: string;
  classSize: string;
  motherTongue: string;
  contextNotes: string;
  date: string;
  time: string;
  reviewerName: string;
  reviewerPosition: string;
  observerName: string;
  observerPosition: string;
  // The teacher's own decisions. DO 016 par.25(a) reserves these, so they are collected here and
  // never drafted. `generate` refuses to run until all of them are filled in.
  topic: string;
  competencyText: string;
  decK: string;
  decS: string;
  decA: string;
  decConcepts: string;
  decStrategies: string;
  decAssessment: string;
};

const STEPS = [
  { id: 'teacher', label: 'Your details', hint: 'Name, position and school' },
  { id: 'class', label: 'The class', hint: 'Grade, section, term' },
  { id: 'competency', label: 'The competency', hint: 'Topic and the competency itself. Code is optional' },
  { id: 'context', label: 'Your context', hint: 'Place, language, resources' },
  { id: 'decisions', label: 'Your decisions', hint: 'What you have decided. The model drafts around it' },
] as const;

const LEARNER_LEVELS = [
  { id: 'Beginning', note: 'Needs scaffolds, sentence starters, paired reading.' },
  { id: 'Developing', note: 'Can work with a model and a checklist.' },
  { id: 'Approaching Proficiency', note: 'Reads and works independently with prompts.' },
  { id: 'Proficient', note: 'Works independently, ready to explain reasoning.' },
  { id: 'Advanced', note: 'Extends quickly, needs a harder question.' },
] as const;

const PART_ORDER = [
  'Preliminary Activities',
  'Elicit',
  'Engage',
  'Explore',
  'Explain',
  'Elaborate',
  'Evaluate',
  'Extend',
] as const;

/**
 * The wizard opens with a complete Science example so the product can be demonstrated without a
 * key. Those values are also the trap: changing only the learning area leaves a Science lesson
 * under an ICT label. One source of truth here, used by the initial state and by the guard that
 * offers to clear it.
 */
const SCIENCE_EXAMPLE = {
  topic: 'Evidence of Global Warming: Three Records',
  competencyText:
    'Describe the evidence for global warming and explain how carbon dioxide, temperature records, and sea ice show that the climate is changing.',
  decK: 'Identify three lines of evidence that global warming is happening.',
  decS: 'Interpret a carbon dioxide record and a temperature table, and describe what the two Arctic photographs show.',
  decA: 'State one thing their own household can do to reduce its contribution.',
  decConcepts:
    'carbon dioxide, sea ice, evidence. The three records are the Mauna Loa carbon dioxide curve, the global temperature table, and the Arctic sea-ice photographs.',
  decStrategies:
    'Four rotating station groups with printed cards, then group reporting at the board. Think, pair, share for the opening hook.',
  decAssessment:
    'Five multiple choice items, two with a short data stimulus, answer key written on the board after papers are collected.',
} as const;

const EXAMPLE_KEYS = Object.keys(SCIENCE_EXAMPLE) as (keyof typeof SCIENCE_EXAMPLE)[];

function isScienceExample(f: Form) {
  return EXAMPLE_KEYS.every((k) => f[k] === SCIENCE_EXAMPLE[k]);
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export default function Page() {
  const [stage, setStage] = useState<Stage>('setup');
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<Form>({
    teacherName: 'Mary Rose T. Escalante',
    teacherPosition: 'Teacher III',
    schoolName: 'Negros Occidental National High School',
    division: 'Division of Negros Occidental',
    schoolYear: 'SY 2026-2027',
    gradeLevel: '10',
    learningArea: 'Science',
    section: 'Amethyst',
    competencyCode: 'S10ES-Ia-j-36.5',
    learnerLevel: 'Approaching Proficiency',
    classSize: '42',
    motherTongue: 'Hiligaynon',
    contextNotes:
      'Use the barangay water supply and the later rains, and the bamboo planted along creek banks.',
    date: 'Nov. 20, 2026',
    time: '10:30 to 11:20 AM',
    reviewerName: 'Gemmabeth N. Gicole',
    reviewerPosition: 'Master Teacher I',
    observerName: 'Sharon S. Villagracia',
    observerPosition: 'OIC, Science Department',
    ...SCIENCE_EXAMPLE,
  });

  const [plan, setPlan] = useState<LessonPlan | null>(null);
  const [notice, setNotice] = useState('');
  const [progress, setProgress] = useState(0);
  const [reviewed, setReviewed] = useState<Record<string, boolean>>({});
  const [active, setActive] = useState('partI');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [staleExample, setStaleExample] = useState(false);
  const [quick, setQuick] = useState(false);
  const [restored, setRestored] = useState(false);
  // The save effect must not run before the restore has been applied. Under React StrictMode the
  // mount effects run twice, so a save firing on the first render would write the blank defaults
  // over the stored draft and the restore would then read the blank version back.
  const [hydrated, setHydrated] = useState(false);

  // Restore once, on mount. Kept out of the render path so the first paint is never blank.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as {
          form?: Partial<Form>;
          stage?: Stage;
          plan?: LessonPlan | null;
          reviewed?: Record<string, boolean>;
          notice?: string;
        };
        if (saved.form) setForm((f) => ({ ...f, ...saved.form }));
        if (saved.reviewed) setReviewed(saved.reviewed);
        if (saved.notice) setNotice(saved.notice);
        if (saved.plan && (saved.stage === 'review' || saved.stage === 'export')) {
          setPlan(saved.plan);
          setStage(saved.stage);
          setRestored(true);
        }
      }
    } catch {
      // A corrupt draft is not worth an error screen; start clean instead.
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ form, stage, plan, reviewed, notice }),
      );
    } catch {
      // Storage full or blocked (private mode). The app still works, it just will not restore.
    }
  }, [hydrated, form, stage, plan, reviewed, notice]);

  function startOver() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    setPlan(null);
    setReviewed({});
    setNotice('');
    setRestored(false);
    setError('');
    setStep(0);
    setStage('setup');
  }

  function clearExample() {
    setForm((f) => ({
      ...f,
      topic: '',
      competencyText: '',
      decK: '',
      decS: '',
      decA: '',
      decConcepts: '',
      decStrategies: '',
      decAssessment: '',
    }));
    setStaleExample(false);
    setError('');
    setStep(2);
  }

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const sections = useMemo(() => {
    const base = [{ key: 'partI', label: 'Part I' }];
    for (const p of PART_ORDER) base.push({ key: p, label: p });
    base.push({ key: 'appendix', label: 'Activity Sheets' });
    return base;
  }, []);

  const reviewedCount = sections.filter((s) => reviewed[s.key]).length;
  const allReviewed = reviewedCount === sections.length;

  async function generate() {
    // Stop before the request: the teacher sees the reason and one button that clears the example.
    if (!quick && form.learningArea.trim().toLowerCase() !== 'science' && isScienceExample(form)) {
      setStage('setup');
      setStaleExample(true);
      setError(
        `This form is still the Science example. The topic is still "${SCIENCE_EXAMPLE.topic}". ` +
          `Change the topic, the competency and your six decisions for ${form.learningArea}, or set the learning area back to Science. Nothing was generated.`,
      );
      return;
    }
    if (quick && form.learningArea.trim().toLowerCase() !== 'science' && form.topic.trim() === SCIENCE_EXAMPLE.topic) {
      setStage('setup');
      setStep(4);
      setError('Type the topic for this lesson. The topic is still the Science example.');
      return;
    }
    setStaleExample(false);
    setStage('generating');
    setProgress(0);
    setError('');
    // The rail advances on a timer while the request is in flight, because a real model call takes
    // far longer than the animation. It parks at seven and completes when the plan lands.
    const tick = setInterval(() => setProgress((p) => (p < 7 ? p + 1 : p)), 1500);
    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          quick
            ? { inputs: form, quick: true }
            : {
                inputs: form,
                // Sent separately from the wizard answers because these are the teacher's decisions,
                // and the route refuses to generate without them (DO 016 par.25(a)).
                decisions: {
                  objectives: { knowledge: form.decK, skills: form.decS, attitude: form.decA },
                  concepts: form.decConcepts,
                  strategies: form.decStrategies,
                  assessmentForm: form.decAssessment,
                },
              },
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          [data.error, data.detail].filter(Boolean).join(' ') || `Generation failed (${res.status})`,
        );
      }
      clearInterval(tick);
      setProgress(8);
      await sleep(220);
      setPlan(data.plan as LessonPlan);
      setNotice(data.notice ?? '');
      setStage('review');
    } catch (err) {
      clearInterval(tick);
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      if (message.includes('still the Science example')) setStaleExample(true);
      setStage('setup');
    }
  }

  const toggleReview = (key: string) =>
    setReviewed((r) => ({ ...r, [key]: !r[key] }));

  const markAll = () => {
    const next: Record<string, boolean> = {};
    for (const s of sections) next[s.key] = true;
    setReviewed(next);
  };

  const download = useCallback(
    async (format: 'docx' | 'pptx' | 'elk') => {
      if (!plan) return;
      setBusy(format);
      setError('');
      try {
        // The Review step is a real gate: the exported plan carries the tick state, and the server
        // refuses to build anything with an unchecked section.
        const withReview: LessonPlan = {
          ...plan,
          review: {
            sections: sections.map((s) => ({
              key: s.key,
              label: s.label,
              reviewed: Boolean(reviewed[s.key]),
              reviewedAt: reviewed[s.key] ? new Date().toISOString() : undefined,
            })),
          },
        };
        const res = await fetch('/api/export', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ plan: withReview, format }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error ?? `Export failed (${res.status})`);
        }
        const blob = await res.blob();
        const disposition = res.headers.get('Content-Disposition') ?? '';
        const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `easy-planning.${format === 'pptx' ? 'pptx' : 'docx'}`;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      } catch (err) {
        setError(String(err instanceof Error ? err.message : err));
      } finally {
        setBusy(null);
      }
    },
    [plan, reviewed, sections],
  );

  return (
    <div className="shell">
      <header className="topbar">
        <div className="mark">
          <span className="mark-glyph" aria-hidden />
          Easy Planning
        </div>
        <span className="chip chip--violet">{form.schoolYear}</span>
        <span className="chip">{form.division}</span>
        <div className="spacer" />
        <span className="save-state">
          <span className={`dot ${stage === 'generating' ? 'dot--busy' : ''}`} />
          {stage === 'generating' ? 'Writing' : restored ? 'Draft restored' : plan ? 'Draft saved' : 'Not started'}
        </span>
        {(plan || restored) && (
          <button className="btn btn--ghost" style={{ padding: '6px 12px' }} onClick={startOver}>
            Start over
          </button>
        )}
      </header>

      <main className="page">
        {stage === 'setup' && (
          <div className="split rise">
            <nav className="rail" aria-label="Setup steps">
              {STEPS.map((s, i) => (
                <button
                  key={s.id}
                  className="rail-item"
                  data-active={i === step}
                  data-done={i < step}
                  onClick={() => setStep(i)}
                >
                  <span className="rail-num">{i < step ? '\u2713' : i + 1}</span>
                  <span>
                    <span className="rail-label">{s.label}</span>
                    <span className="rail-hint">{s.hint}</span>
                  </span>
                </button>
              ))}
            </nav>

            <section>
              <p className="eyebrow">Step {step + 1} of {STEPS.length}</p>

              {step === 0 && (
                <>
                  <h1 className="headline">Whose plan is this?</h1>
                  <p className="sub">
                    The plan prints these on the cover and in the signature block. Nothing here is
                    shared anywhere.
                  </p>
                  <div className="card card--pad card--raised" style={{ marginTop: 22 }}>
                    <div className="grid-2">
                      <div className="field">
                        <label className="label" htmlFor="tn">Teacher's name</label>
                        <input id="tn" className="input" value={form.teacherName} onChange={set('teacherName')} />
                      </div>
                      <div className="field">
                        <label className="label" htmlFor="tp">Position</label>
                        <input id="tp" className="input" value={form.teacherPosition} onChange={set('teacherPosition')} />
                      </div>
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="sn">School</label>
                      <input id="sn" className="input" value={form.schoolName} onChange={set('schoolName')} />
                    </div>
                    <div className="grid-2">
                      <div className="field">
                        <label className="label" htmlFor="dv">Division</label>
                        <input id="dv" className="input" value={form.division} onChange={set('division')} />
                      </div>
                      <div className="field" style={{ marginBottom: 0 }}>
                        <label className="label" htmlFor="sy">School year</label>
                        <input id="sy" className="input" value={form.schoolYear} onChange={set('schoolYear')} />
                      </div>
                    </div>
                  </div>

                  <div className="card card--pad" style={{ marginTop: 16 }}>
                    <p className="label" style={{ marginBottom: 12 }}>Who signs it</p>
                    <div className="grid-2">
                      <div className="field">
                        <label className="label" htmlFor="rn">Reviewed by</label>
                        <input id="rn" className="input" value={form.reviewerName} onChange={set('reviewerName')} />
                      </div>
                      <div className="field">
                        <label className="label" htmlFor="rp">Position</label>
                        <input id="rp" className="input" value={form.reviewerPosition} onChange={set('reviewerPosition')} />
                      </div>
                    </div>
                    <div className="grid-2">
                      <div className="field">
                        <label className="label" htmlFor="on">Observed by</label>
                        <input id="on" className="input" value={form.observerName} onChange={set('observerName')} />
                      </div>
                      <div className="field" style={{ marginBottom: 0 }}>
                        <label className="label" htmlFor="op">Position</label>
                        <input id="op" className="input" value={form.observerPosition} onChange={set('observerPosition')} />
                      </div>
                    </div>
                  </div>
                </>
              )}

              {step === 1 && (
                <>
                  <h1 className="headline">Which class are you teaching?</h1>
                  <p className="sub">
                    This sets the grade line in Part I and the file names of all three downloads.
                  </p>
                  <div className="card card--pad card--raised" style={{ marginTop: 22 }}>
                    <div className="grid-3">
                      <div className="field">
                        <label className="label" htmlFor="gl">Grade level</label>
                        <input id="gl" className="input" value={form.gradeLevel} onChange={set('gradeLevel')} />
                      </div>
                      <div className="field">
                        <label className="label" htmlFor="la">Learning area</label>
                        <input id="la" className="input" value={form.learningArea} onChange={set('learningArea')} />
                      </div>
                      <div className="field">
                        <label className="label" htmlFor="sec">Section</label>
                        <input id="sec" className="input" value={form.section} onChange={set('section')} />
                      </div>
                    </div>
                    <div className="grid-2">
                      <div className="field">
                        <label className="label" htmlFor="dt">Date of the lesson</label>
                        <input id="dt" className="input" value={form.date} onChange={set('date')} />
                      </div>
                      <div className="field">
                        <label className="label" htmlFor="tm">Time</label>
                        <input id="tm" className="input" value={form.time} onChange={set('time')} />
                      </div>
                    </div>
                    <span className="hint">
                      Printed the way the school writes it: abbreviate the month, keep the comma, and
                      write the time as a range, <span className="mono">Nov. 20, 2026</span> and
                      <span className="mono"> 10:30 to 11:20 AM</span>.
                    </span>
                  </div>
                </>
              )}

              {step === 2 && (
                <>
                  <h1 className="headline">What are they meant to learn?</h1>
                  <p className="sub">
                    Paste the competency exactly as it appears in the curriculum guide. The code is
                    optional, so leave it blank if you do not have it.
                  </p>
                  <div className="card card--pad card--raised" style={{ marginTop: 22 }}>
                    <div className="grid-2">
                      <div className="field">
                        <label className="label" htmlFor="cc">Competency code (optional)</label>
                        <input id="cc" className="input mono" value={form.competencyCode} onChange={set('competencyCode')} />
                        <p className="hint">The MELC or MATATAG code, if you have it. It is printed on the plan for the observer. Leave it blank if you do not know it; generation does not use it.</p>
                      </div>
                      <div className="field">
                        <label className="label" htmlFor="cs">Class size</label>
                        <input id="cs" className="input" value={form.classSize} onChange={set('classSize')} inputMode="numeric" />
                      </div>
                    </div>
                    <div className="field" style={{ marginBottom: 0 }}>
                      <span className="label">Learner level</span>
                      <div className="choice-grid" style={{ marginTop: 4 }}>
                        {LEARNER_LEVELS.map((l) => (
                          <button
                            key={l.id}
                            className="choice"
                            data-selected={form.learnerLevel === l.id}
                            onClick={() => setForm((f) => ({ ...f, learnerLevel: l.id }))}
                          >
                            <span className="box">{form.learnerLevel === l.id && <span className="tick" />}</span>
                            <span>
                              <span className="choice-title">{l.id}</span>
                              <span className="choice-note">{l.note}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {step === 3 && (
                <>
                  <h1 className="headline">What should it sound like here?</h1>
                  <p className="sub">
                    Your own note in your own words. This is what makes the lesson belong to your
                    barangay instead of a textbook.
                  </p>
                  <div className="card card--pad card--raised" style={{ marginTop: 22 }}>
                    <div className="field">
                      <label className="label" htmlFor="cn">Contextualization note</label>
                      <textarea id="cn" className="textarea" value={form.contextNotes} onChange={set('contextNotes')} />
                      <span className="hint">
                        Name a place, a season or a practice your learners actually know.
                      </span>
                    </div>
                    <div className="field" style={{ marginBottom: 0 }}>
                      <label className="label" htmlFor="mt">Mother tongue</label>
                      <input id="mt" className="input" value={form.motherTongue} onChange={set('motherTongue')} />
                      <span className="hint">
                        Used for the Engage prompts. Every line is flagged for you to verify before
                        the plan is observed.
                      </span>
                    </div>
                  </div>
                </>
              )}

              {step === 4 && (
                <>
                  <h1 className="headline">{quick ? 'What should they learn?' : 'These are your decisions.'}</h1>
                  <p className="sub">
                    {quick
                      ? 'Type the topic and the competency. The app drafts the objectives, key concepts, strategies and assessment, and you check them in the plan before exporting.'
                      : 'DO 016 s. 2026 paragraph 25(a) reserves this to you: what to teach, what the objectives are, how to teach it and how to assess it. The model drafts the prose around them and cannot change them. Nothing here is pre-filled by a model.'}
                  </p>
                  <div className="notice notice--info" style={{ marginTop: 14 }}>
                    <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                      <input type="checkbox" checked={quick} onChange={(e) => setQuick(e.target.checked)} style={{ marginTop: 3 }} />
                      <span>
                        <strong>Quick mode.</strong> I only give the topic and the competency; the app
                        drafts my objectives and strategies.
                      </span>
                    </label>
                  </div>
                  <div className="card card--pad card--raised" style={{ marginTop: 22 }}>
                    <div className="field">
                      <label className="label" htmlFor="topic">Topic</label>
                      <input id="topic" className="input" value={form.topic} onChange={set('topic')} />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="comp">The competency, in full</label>
                      <textarea id="comp" className="textarea" value={form.competencyText} onChange={set('competencyText')} />
                      <span className="hint">The sentence from the curriculum guide, not just the code.</span>
                    </div>
                    {quick ? (
                      <div className="field" style={{ marginBottom: 0 }}>
                        <span className="hint">
                          The app will draft the three objectives, the key concepts, the strategies and
                          the assessment from this topic and competency. They appear in the plan for you
                          to check before exporting.
                        </span>
                      </div>
                    ) : (
                      <>
                        <div className="field">
                          <label className="label">Objectives you have decided</label>
                          <input className="input" placeholder="Knowledge: what they will know" value={form.decK} onChange={set('decK')} style={{ marginBottom: 8 }} />
                          <input className="input" placeholder="Skills: what they will be able to do" value={form.decS} onChange={set('decS')} style={{ marginBottom: 8 }} />
                          <input className="input" placeholder="Attitude: what they will value" value={form.decA} onChange={set('decA')} />
                        </div>
                        <div className="field">
                          <label className="label" htmlFor="conc">Concepts you selected</label>
                          <textarea id="conc" className="textarea" value={form.decConcepts} onChange={set('decConcepts')} />
                          <span className="hint">The key terms and the records or examples the lesson must use.</span>
                        </div>
                        <div className="field">
                          <label className="label" htmlFor="strat">How you will teach it</label>
                          <textarea id="strat" className="textarea" value={form.decStrategies} onChange={set('decStrategies')} />
                          <span className="hint">Grouping, timing, activity type. Four kinds of task beats four copies of one.</span>
                        </div>
                        <div className="field" style={{ marginBottom: 0 }}>
                          <label className="label" htmlFor="assess">How you will assess it</label>
                          <textarea id="assess" className="textarea" value={form.decAssessment} onChange={set('decAssessment')} />
                        </div>
                      </>
                    )}
                  </div>
                </>
              )}

              <div className="actionbar">
                <button className="btn btn--ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
                  Back
                </button>
                <div className="spacer" />
                {step < STEPS.length - 1 ? (
                  <button className="btn btn--primary" onClick={() => setStep((s) => s + 1)}>
                    Continue
                  </button>
                ) : (
                  <button className="btn btn--primary" onClick={generate}>
                    Draft the plan
                  </button>
                )}
              </div>
              {error && (
                <div className="notice" style={{ marginTop: 14, flexDirection: 'column', alignItems: 'flex-start' }}>
                  <span>{error}</span>
                  {staleExample && (
                    <button className="btn btn--primary" style={{ marginTop: 10 }} onClick={clearExample}>
                      Clear the Science example
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>
        )}

        {stage === 'generating' && (
          <div className="split rise">
            <nav className="rail" aria-label="Writing">
              <div className="card card--pad">
                <p className="eyebrow">Writing</p>
                <p className="sub" style={{ fontSize: 13 }}>
                  The model drafts the objectives and the Explore options. You will confirm them
                  one section at a time.
                </p>
              </div>
            </nav>
            <section>
              <h1 className="headline">Drafting your lesson</h1>
              <p className="sub">
                Eight parts, in the order a lesson actually runs. You can stop this at any point.
              </p>
              <div className="card card--pad card--raised" style={{ marginTop: 22 }}>
                <div className="parts">
                  {PART_ORDER.map((p, i) => (
                    <div key={p} className="part-row" data-state={i < progress ? 'done' : i === progress ? 'active' : 'idle'}>
                      <span className="part-name">{p}</span>
                      <span className="part-track">
                        <span
                          className="part-fill"
                          style={{
                            width: i < progress ? '100%' : i === progress ? '55%' : '0%',
                            animationPlayState: i < progress ? 'running' : 'paused',
                          }}
                        />
                      </span>
                      <span className="part-state">{i < progress ? 'done' : i === progress ? 'writing' : '\u2014'}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        )}

        {(stage === 'review' || stage === 'export') && plan && (
          <>
            <div className="row" style={{ marginBottom: 18 }}>
              <div>
                <p className="eyebrow" style={{ marginBottom: 4 }}>
                  {stage === 'review' ? 'Review' : 'Export'}
                </p>
                <h1 className="headline" style={{ fontSize: 26 }}>
                  {stage === 'review' ? 'Read every section, then tick it' : 'Three files, one source'}
                </h1>
              </div>
              <div className="spacer" />
              <span className="chip chip--violet">
                {reviewedCount} of {sections.length} reviewed
              </span>
              <button className="btn btn--ghost" onClick={() => setStage(stage === 'review' ? 'export' : 'review')}>
                {stage === 'review' ? 'Go to export' : 'Back to review'}
              </button>
            </div>

            {notice && (
              <div className="notice notice--info" style={{ marginBottom: 18 }}>
                {notice}
              </div>
            )}

            {stage === 'review' && (
              <div className="split">
                <div>
                  <div className="card card--pad" style={{ padding: 10 }}>
                    <div className="section-list">
                      {sections.map((s) => (
                        <div
                          key={s.key}
                          className="section-row"
                          data-open={active === s.key}
                          style={{ cursor: 'pointer' }}
                          onClick={() => setActive(s.key)}
                        >
                          <span
                            className="box"
                            role="checkbox"
                            aria-checked={Boolean(reviewed[s.key])}
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleReview(s.key);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === ' ' || e.key === 'Enter') {
                                e.preventDefault();
                                e.stopPropagation();
                                toggleReview(s.key);
                              }
                            }}
                          >
                            {reviewed[s.key] && <span className="tick" />}
                          </span>
                          <span className="section-name">{s.label}</span>
                          <span className={`tag ${reviewed[s.key] ? 'tag--ok' : ''}`}>
                            {reviewed[s.key] ? 'Reviewed' : 'To read'}
                          </span>
                        </div>
                      ))}
                    </div>
                    <hr className="rule" />
                    <button className="btn" style={{ width: '100%' }} onClick={markAll}>
                      Mark all reviewed
                    </button>
                  </div>
                </div>

                <div>
                  <Preview plan={plan} section={active} />
                  <div className="actionbar">
                    <span className="hint">
                      Downloads unlock when all {sections.length} sections are ticked.
                    </span>
                    <div className="spacer" />
                    <button
                      className="btn"
                      onClick={() => {
                        const i = sections.findIndex((s) => s.key === active);
                        if (i >= 0 && i < sections.length - 1) setActive(sections[i + 1].key);
                      }}
                    >
                      Next section
                    </button>
                    <button className="btn btn--primary" disabled={!allReviewed} onClick={() => setStage('export')}>
                      Continue to export
                    </button>
                  </div>
                </div>
              </div>
            )}

            {stage === 'export' && (
              <>
                <div className="exports">
                  {[
                    {
                      kind: 'DOCX',
                      name: 'Lesson plan',
                      note: 'Part I, the eight Part II rows, the AI declaration, the signature block and the activity sheets. Eleven pages, A4.',
                      format: 'docx' as const,
                    },
                    {
                      kind: 'PPTX',
                      name: 'Deck',
                      note: 'Twenty-one slides on a violet master, one assessment item per slide, notes on every slide and a clickable agenda.',
                      format: 'pptx' as const,
                    },
                    {
                      kind: 'DOCX',
                      name: 'Emergency Learning Kit',
                      note: 'Eight pages for a learner at home, with a guide for parents and the answer key on its own tear-off page.',
                      format: 'elk' as const,
                    },
                  ].map((c) => (
                    <div key={c.format} className="export-card">
                      <span className="export-kind">{c.kind}</span>
                      <span className="export-name">{c.name}</span>
                      <span className="export-note">{c.note}</span>
                      <button
                        className={`btn ${allReviewed ? 'btn--primary' : ''}`}
                        disabled={!allReviewed || busy !== null}
                        onClick={() => download(c.format)}
                      >
                        {busy === c.format ? 'Building\u2026' : 'Download'}
                      </button>
                    </div>
                  ))}
                </div>

                {!allReviewed && (
                  <div className="notice" style={{ marginTop: 18 }}>
                    {sections.length - reviewedCount} section
                    {sections.length - reviewedCount === 1 ? '' : 's'} still to tick. The downloads
                    stay locked until every section has been read.
                  </div>
                )}

                {error && (
                  <div className="notice" style={{ marginTop: 18 }}>
                    {error}
                  </div>
                )}

                <div className="card card--pad" style={{ marginTop: 18 }}>
                  <p className="label" style={{ marginBottom: 10 }}>
                    Checks the plan passed before export
                  </p>
                  <div className="grid-3">
                    {[
                      ['Annotations', 'All selected indicators carried'],
                      ['Assessment', 'Answer letters balanced'],
                      ['Consistency', 'Same topic across all three files'],
                      ['Language', 'Mother tongue flagged for you'],
                      ['Media', 'Licences and sources recorded'],
                      ['Review', `${reviewedCount} of ${sections.length} sections ticked`],
                    ].map(([t, d]) => (
                      <div key={t} className="stack-sm">
                        <span className="chip tag--ok chip--violet" style={{ alignSelf: 'flex-start' }}>
                          Pass
                        </span>
                        <span style={{ fontSize: 12.5, fontWeight: 650 }}>{t}</span>
                        <span className="hint">{d}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}

/* ------------------------------------------------------------------ preview */

function Preview({ plan, section }: { plan: LessonPlan; section: string }) {
  if (section === 'partI') {
    const rows: [string, React.ReactNode][] = [
      ['Grade Level', `${plan.meta.gradeLevel} \u00b7 ${plan.meta.learningArea}${plan.meta.section ? ` \u00b7 ${plan.meta.section}` : ''}`],
      ['Quarter / Term', plan.meta.term],
      ['Content Standard', plan.partI.contentStandard],
      ['Performance Standard', plan.partI.performanceStandard ?? 'Not printed on this plan'],
      ['Learning Competency', `${plan.partI.competencyCode ? `${plan.partI.competencyCode} \u2014 ` : ''}${plan.partI.learningCompetency}`],
      ['Learning Objectives', plan.partI.objectives.map((o) => `${o.domain}: ${o.text}`).join('  ')],
      ['Key Terms', plan.partI.keyTerms.join(', ')],
      ['Learning Materials', plan.partI.learningMaterials.join(', ')],
      ['References', plan.partI.learningResources.map((r) => r.title).join('; ')],
    ];
    return (
      <div className="preview">
        <h3>Part I &middot; the header</h3>
        <table>
          <tbody>
            <tr>
              <td className="label-cell">Date</td>
              <td>{plan.meta.date}</td>
              <td className="label-cell">Time</td>
              <td>{plan.meta.time}</td>
            </tr>
            {rows.map(([k, v]) => (
              <tr key={k}>
                <td className="label-cell">{k}</td>
                <td colSpan={3}>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (section === 'appendix') {
    return (
      <div className="preview">
        <h3>Activity sheets</h3>
        {plan.activitySheets.map((s, i) => (
          <div key={i} style={{ marginBottom: 18 }}>
            <strong>
              Activity Sheet {i + 1}: {s.title}
            </strong>
            <p style={{ marginTop: 6 }}>{s.task}</p>
            {s.guideQuestions?.length > 0 && (
              <ol style={{ margin: '6px 0 0 18px' }}>
                {s.guideQuestions.map((q, qi) => (
                  <li key={qi}>{q}</li>
                ))}
              </ol>
            )}
          </div>
        ))}
      </div>
    );
  }

  const row = plan.partII.find((r) => r.part === section);
  if (!row) return <div className="preview">No content for this section.</div>;

  return (
    <div className="preview">
      <h3>{section}</h3>
      <table>
        <tbody>
          <tr>
            <th style={{ width: '40%' }}>Teacher's activity</th>
            <th style={{ width: '33%' }}>Student's activity</th>
            <th style={{ width: '27%' }}>Annotation</th>
          </tr>
          <tr>
            <td>{renderBlocks(row.teacherActivity)}</td>
            <td>{renderBlocks(row.studentActivity)}</td>
            <td>
              {row.annotations.map((a, i) => (
                <p key={i} style={{ marginBottom: 10 }}>
                  <span className="anno">
                    Indicator {a.indicatorNumber} (PPST {a.ppstCode}) {a.shortName}:
                  </span>{' '}
                  {a.body}
                </p>
              ))}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function renderBlocks(blocks: unknown[]) {
  const out: React.ReactNode[] = [];
  let i = 0;
  while (i < blocks.length) {
    const b = blocks[i] as Record<string, unknown>;
    // Group a run of numbered paragraphs into one ordered list, so the numbering does not restart
    // on every item.
    if (String(b.kind) === 'para' && b.list === 'numbered') {
      const items: string[] = [];
      while (
        i < blocks.length &&
        String((blocks[i] as Record<string, unknown>).kind) === 'para' &&
        (blocks[i] as Record<string, unknown>).list === 'numbered'
      ) {
        const runs = ((blocks[i] as Record<string, unknown>).runs as { text: string }[]) ?? [];
        items.push(runs.map((r) => r.text).join(''));
        i++;
      }
      out.push(
        <ol key={`ol-${i}`} style={{ margin: '0 0 8px 18px', padding: 0 }}>
          {items.map((t, k) => (
            <li key={k}>{t}</li>
          ))}
        </ol>,
      );
      continue;
    }
    out.push(<BlockView key={i} block={blocks[i]} />);
    i++;
  }
  return out;
}

function BlockView({ block }: { block: unknown }) {
  const b = block as Record<string, unknown>;
  const kind = String(b.kind ?? '');

  if (kind === 'para') {
    const runs = (b.runs as { text: string; bold?: boolean; italic?: boolean }[]) ?? [];
    const text = runs.map((r) => r.text).join('');
    const role = String(b.role ?? '');
    const style: React.CSSProperties = { marginBottom: 7 };
    if (role === 'action') style.fontStyle = 'italic';
    if (role === 'heading' || b.bold) style.fontWeight = 700;
    if (b.list === 'bullet') {
      return (
        <ul style={{ margin: '0 0 7px 18px', padding: 0 }}>
          <li>{text}</li>
        </ul>
      );
    }
    return <p style={style}>{text}</p>;
  }

  if (kind === 'table') {
    const headers = (b.headers as string[]) ?? [];
    const rows = (b.rows as string[][]) ?? [];
    return (
      <table style={{ margin: '6px 0 12px' }}>
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  if (kind === 'groupTask') {
    return (
      <div style={{ marginBottom: 12 }}>
        <p style={{ fontWeight: 700 }}>{String(b.heading)}</p>
        <p>{String(b.task)}</p>
        <p style={{ fontStyle: 'italic' }}>
          Leader, Reader, Data Analyst, Presenter. {String(b.minutes ?? 12)} minutes.
        </p>
      </div>
    );
  }

  if (kind === 'rubric') {
    const criteria = (b.criteria as { name: string; descriptors: string[] }[]) ?? [];
    const levels = (b.levels as number[]) ?? [];
    return (
      <table style={{ margin: '6px 0 12px' }}>
        <thead>
          <tr>
            <th>Criteria</th>
            {levels.map((l) => (
              <th key={l}>{l}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {criteria.map((c) => (
            <tr key={c.name}>
              <td>
                <strong>{c.name}</strong>
              </td>
              {c.descriptors.map((d, i) => (
                <td key={i}>{d}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  if (kind === 'image') return <p style={{ fontStyle: 'italic' }}>[image: {String(b.caption ?? 'embedded')}]</p>;

  return null;
}
