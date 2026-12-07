# SpeakMirror — Marking Scheme v1

> Owner: Akshat Tomar
> Purpose: the single rubric used to score every SpeakMirror session — 150 topics over about 5 months — and to track improvement.
> Who uses it: me (manual passes), the AI evaluator (final score out of 100), the tracker artifact (trends), and Antigravity (to build the checklists and report).

---

## Level 0 — How a Session Is Scored

```
Topic → Research 3:00 (write a technique plan) → Speak 5:00 (recording)
   → Pass 1 🎧 Audio only   → I rate Queen + Princess (voice) items, tick red flags, write notes
   → Pass 2 🎥 Video only   → I rate Prince + Princess (body) items, tick red flags, write notes
   → Pass 3 🎬 Both         → I rate congruence items, tick red flags, write notes
   → App report (.md)       → transcript + measured metrics + all my ratings, ticks and notes
   → AI evaluator           → gets report + audio file + this scheme → final score /100 + tracker JSON
   → Tracker artifact       → stores the JSON, shows trends, weak categories, weak techniques
```

**Who scores what**

| Pillar | Max points | Scored by | Evidence used |
|---|---|---|---|
| 👑 King — Content | 25 | AI evaluator | Transcript, research notes |
| 📜 Minister — Framing & structure | 20 | AI evaluator | Transcript, technique plan, intro/conclusion marks |
| 👸 Queen — Delivery (voice) | 20 | Me 50% + AI 50% | My Pass 1 and 3 ratings; audio file and measured metrics |
| 🤴 Prince — Body language | 15 | Me 100% | My Pass 2 and 3 ratings (the AI cannot see the video) |
| 👧 Princess — Audience engagement | 10 | Me 60% + AI 40% | My ratings from all passes; transcript |
| ✍️ Scribe — Language | 5 | AI evaluator | Transcript |
| ⏱️ Timekeeper — Time management | 5 | Formula | Measured speaking time and section marks |
| **Total** | **100** | | |

**Why these weights**
- The King stays the largest pillar, as the Royal Family post says: without content, delivery has nothing to carry.
- The Minister is a separate 20-point pillar because choosing and applying the right framing technique (KWA, SPELT, SCAMPER, POPBEANS, VAP, PEEP, STARL) is what interview and GD panels reward most for structured thinking.
- The Queen and Prince together are 35 points, because in a 5-minute solo take voice and body decide whether the content gets through at all.
- The Scribe and Timekeeper are small but tracked, because they are easy, reliable wins.

---

## Level 1 — Before Speaking: Setup and Technique Plan

### 1.1 Camera setup (needed for fair Prince scoring)
- Frame from the top of the head to the waist so the hands are visible when gesturing.
- Lens at eye level, face lit from the front, plain background.
- Sit or stand the same way every session so the scores are comparable.
- If framing hides the hands, still rate what is visible and tick **RF-B7**. Fix the setup before the next session.

### 1.2 Technique plan (written in the research notes)
The **first line** of the research notes is always the plan, in this format:

```
Plan: <opening technique> → <body technique(s)> → <point technique> | Stance: <one line>
Example: Plan: KWA → SPELT + VAP → PEEP | Stance: Delimitation is needed, but with a cap that protects states that controlled population.
```

The AI evaluator compares what I planned, what I actually did, and what the scheme recommends for that topic (Level 6).

---

## Level 2 — Manual Rating Scale

Every manual item is phrased as a **good behaviour**, so a higher rating is always better.

| Rating | Label | Meaning |
|---|---|---|
| 0 | Missing | I did not do it, or did the opposite for most of the talk |
| 1 | Partly | I did it sometimes or inconsistently, or did it in one half only |
| 2 | Strong | I did it consistently and naturally through the talk |

**Rules**
- Rate every item before saving a pass. There is no N/A.
- Rate what you see and hear, not what you intended.
- If you are unsure between two ratings, pick the **lower** one. Self-review is only useful if it is strict.
- Write the **timestamp** (`m:ss`) in the notes for any red flag or standout moment, so the AI can check it against the audio.
- Notes boxes are per pillar, per pass. Use them for anything specific that no checklist item covers (for example "kept clicking my pen at 2:10–2:40", "voice cracked on the statistic at 3:05").

---

## Level 3 — Pass 1 🎧 Audio Only

Listen with the screen covered or the waveform view. Judge only what you hear.

| ID | Pillar | Item | What to check | 0 = Missing | 2 = Strong |
|---|---|---|---|---|---|
| A1 | Queen | **Comfortable pace** | Speed lets a listener follow every idea without effort (roughly 130–160 words per minute). | Rushed or dragging for most of the talk. | Steady, easy-to-follow speed throughout. |
| A2 | Queen | **Pace variation** | Slows down for key ideas, numbers and the stance; moves faster through light context or stories. | One speed from start to end. | Speed clearly changes with the importance of what is said. |
| A3 | Queen | **Volume and projection** | Strong, steady voice that would reach the back of a classroom; no fading. | Quiet, or volume drops often. | Projected and steady at every point. |
| A4 | Queen | **Vocal variety** | Pitch rises and falls with meaning; statements end low, not with a questioning rise (uptalk). | Flat monotone or constant uptalk. | Natural, expressive melody throughout. |
| A5 | Queen | **Emphasis on key words** | Stresses the words that carry the argument: numbers, contrasts, the stance, the takeaway. | Every word weighted the same. | Key words clearly punched in most sentences. |
| A6 | Queen | **Purposeful pauses** | Deliberate 1–2 s pauses before or after key points; silence used instead of fillers while thinking. | No pauses, or only dead pauses from losing track. | Pauses are placed on purpose and add weight. |
| A7 | Queen | **No filler sounds** | um, uh, er, hmm. | Heard in most sentences. | Rare — about one a minute or fewer. |
| A8 | Queen | **No crutch words** | like, so, basically, actually, you know, right, okay used as filler rather than with meaning. | A crutch word in most sentences. | Rare; used only with real meaning. |
| A9 | Queen | **Clean sentences** | No stutters, restarts, false starts or repeated words. | Frequent restarts make sentences hard to follow. | Almost every sentence starts once and finishes. |
| A10 | Queen | **Clear articulation** | Every word clear, word endings pronounced, no mumbling or swallowed syllables. | Several words had to be replayed to understand. | Every word understood the first time. |
| A11 | Queen | **Confident sentence endings** | Sentences finish fully with a settled downward tone; the voice does not trail off into 'and… so…'. | Most sentences fade or trail off. | Sentences land cleanly. |
| A12 | Queen | **Conviction and emotion** | Sounds like I believe what I say, and the tone suits the topic (serious, hopeful, concerned, light). | Sounds like reading a list, no feeling. | Conviction and fitting emotion throughout. |
| A13 | Queen | **Breath control** | No gasping, no running out of breath mid-sentence, no audible rushed breathing. | Often out of breath or squeezing sentences out. | Relaxed breathing, full sentences. |
| A14 | Princess | **Talking to the listener** | Uses 'you', 'we', 'let's', 'imagine'; sounds like a conversation, not a recitation. | Impersonal, recited. | Clearly speaking to someone throughout. |
| A15 | Princess | **Hooks and questions** | Rhetorical questions, a surprising fact, a short story or an 'imagine…' moment that makes the listener think. | None. | At least two well-placed hooks, one of them in the opening. |
| A16 | Princess | **Respect for other views** | States the opposing view fairly before answering it ('Many argue X, and that concern is valid because… however…'); measured language on sensitive topics. | Dismissive, sweeping or one-sided; mocks the other side. | The other side is stated fairly and answered calmly. |
| A17 | Princess | **Relatable examples** | Examples and analogies the audience knows from daily life, campus life or the Indian context. | Only abstract statements. | At least two examples that would make a listener nod. |

**Red flags (tick if it happened at least once)**

- [ ] **RF-A1** Apologised or undercut myself ('sorry', 'I'm not sure but…')
- [ ] **RF-A2** Opened with 'So, my topic is…' or a filler
- [ ] **RF-A3** Ended with 'that's it', 'yeah' or a bare 'thank you' instead of a conclusion
- [ ] **RF-A4** Blanked for more than 3 seconds
- [ ] **RF-A5** Used slang or casual words ('stuff', 'kinda', 'bro', 'whatever')
- [ ] **RF-A6** Stated a fact or number I am not sure is correct
- [ ] **RF-A7** Sounded like reading from notes

**Notes boxes:** Queen notes · Princess notes

---

## Level 4 — Pass 2 🎥 Video Only

Watch muted. Judge only what you see. Optionally watch once at 1.25× to spot repeated habits faster.

| ID | Pillar | Item | What to check | 0 = Missing | 2 = Strong |
|---|---|---|---|---|---|
| B1 | Prince | **Grounded posture** | Upright spine, shoulders back and relaxed, head level, chin parallel to the floor. | Slouched, leaning or head tilted down for most of the talk. | Upright and relaxed throughout. |
| B2 | Prince | **Still base** | No swaying, rocking, shifting weight or chair swivelling. | Constant movement. | Base stays still; movement comes only from purposeful gestures. |
| B3 | Prince | **Gestures used** | Hands visible in frame and active; not hidden, clasped, in pockets or locked on the desk. | Hands hidden or frozen the whole time. | Hands visible and used regularly. |
| B4 | Prince | **Purposeful gestures** | Gestures show meaning: counting points on fingers, showing size, contrasting left and right, pointing to self or audience. | Random or repetitive movement with no meaning. | Most gestures illustrate the words. |
| B5 | Prince | **Controlled, open gestures** | Open palms, inside the gesture box (shoulders to waist, within frame), returning to a neutral rest; no flailing or single repeated chopping motion. | Closed, cramped or wild gestures. | Open, varied and controlled. |
| B6 | Prince | **Eye contact with the audience** | Eyes on the lens for most of the talk. The lens is the audience; in a real GD this becomes a 180° sweep across every member. | Mostly looking at the screen, notes, ceiling or floor. | On the lens about 80% of the time. |
| B7 | Prince | **Eye contact at key moments** | Looks at the lens at sentence ends and on key points; thinking glances are brief and come back. | Looks away or down when finishing sentences. | Holds the lens on every key point and sentence end. |
| B8 | Prince | **Expressive face** | Expression matches the content: concern on problems, brightness on solutions, raised brows on questions. | Blank, frozen or tense face. | Face clearly mirrors the message. |
| B9 | Prince | **Genuine smile** | Natural smile at the opening, closing and light moments; no nervous smile or laugh on serious points. | No smile at all, or nervous laughter. | Warm, well-placed smiles. |
| B10 | Prince | **No nervous habits** | No touching face, hair, neck or nose; no lip biting or licking; no adjusting glasses or clothes; no playing with objects. | Repeated habits throughout. | None seen. |
| B11 | Prince | **Steady head** | Natural nods that support points; no constant bobbing, tilting or jerky movement. | Distracting head movement. | Calm and purposeful. |
| B12 | Prince | **Composed start and finish** | Settled for 1–2 s with eye contact before the first word; holds eye contact 1–2 s after the last word before moving. | Starts mid-movement; looks away or reaches for stop instantly. | Clean, composed start and finish. |
| B13 | Prince | **Relaxed body** | No visible tension in the jaw, shoulders or hands; breathing not visible as raised shoulders. | Visibly tense or stiff. | Relaxed and at ease. |
| B14 | Princess | **Open, inviting presence** | Body open toward the camera, slight lean in on important points; looks like talking with someone, not sitting an exam. | Closed, guarded or distant. | Open and inviting throughout. |

**Red flags (tick if it happened at least once)**

- [ ] **RF-B1** Looked at notes or the screen for long stretches
- [ ] **RF-B2** Touched face, hair or neck
- [ ] **RF-B3** Hands out of frame for most of the take
- [ ] **RF-B4** Nervous laugh or smile on a serious point
- [ ] **RF-B5** Looked away or reached for stop instantly at the end
- [ ] **RF-B6** Frowned, smirked or rolled eyes at my own point
- [ ] **RF-B7** Poor framing or lighting (face dark, head or hands cut off)

**Notes boxes:** Prince notes · Princess notes

---

## Level 5 — Pass 3 🎬 Both Together

Watch normally. Judge how voice, face and body work **together**, and how the talk feels as a whole.

| ID | Pillar | Item | What to check | 0 = Missing | 2 = Strong |
|---|---|---|---|---|---|
| C1 | Queen | **Voice and face agree** | The emotion in the voice matches the face: serious words with a serious face, hopeful words with brightness. | Frequent mismatch (smiling while describing a problem, flat face on a passionate line). | Consistently aligned. |
| C2 | Prince | **Gestures land on the words** | Each gesture hits the stressed word, not before or after it. | Gestures out of sync or late. | Gestures and vocal emphasis land together. |
| C3 | Prince | **Still during pauses** | During pauses the body stays still and the eyes stay on the lens. | Fidgets or looks away in pauses. | Pauses look calm and deliberate. |
| C4 | Princess | **Opening impact** | First 15 s: a hook, a confident voice and eye contact; no 'So, um, my topic is…'. | Weak, apologetic or filler-led start. | The first 15 s would make a listener stop and pay attention. |
| C5 | Princess | **Closing impact** | Last 15 s: a clear takeaway, slower pace, eye contact held; no 'yeah, that's it' or trailing off. | Fizzles out. | Ends on a strong, memorable line. |
| C6 | Queen | **Sustained energy** | Energy in minutes 4–5 is at least as high as in minute 1. | Clear fade in the second half. | Energy held or built to the end. |
| C7 | Queen | **Recovery from slips** | After a blank or stumble: pause, breathe, rephrase and continue; no apology, nervous laugh or visible panic. | Visible panic, apologised or lost the thread. | Slips handled so smoothly they are hard to spot, or no slips. |
| C8 | Prince | **Confident presence** | Overall I look and sound like I believe my view and own the space. | Looks unsure, small or hesitant. | Calm, assured presence throughout. |
| C9 | Princess | **Listener would stay** | Honest test: as a listener, would I have stayed engaged for all five minutes? | Would have tuned out within 2 minutes. | Engaged to the end. |
| C10 | Princess | **Audience feels heard** | Anticipates the listener's thoughts ('you might be thinking…', 'if you're a student…') and makes their view feel valued. | Never acknowledges the listener's perspective. | Does it at least twice, naturally. |
| C11 | Princess | **Poise on sensitive points** | On the most contested claim, voice, face and words stay measured and respectful while still taking a clear stand. | Heated, defensive or sarcastic, or avoids taking any stand. | A clear stand delivered with calm, professional poise. |

**Red flags (tick if it happened at least once)**

- [ ] **RF-C1** Lost my train of thought
- [ ] **RF-C2** Contradicted my own stance
- [ ] **RF-C3** Repeated the same point
- [ ] **RF-C4** Ran out of content before 4:00
- [ ] **RF-C5** Went past 5:30
- [ ] **RF-C6** Made a personal or sweeping remark about a group on a sensitive topic

**Notes boxes:** Queen notes · Prince notes · Princess notes · General notes

### Manual item count per pillar

| Pillar | Pass 1 | Pass 2 | Pass 3 | Total items | Max raw |
|---|---|---|---|---|---|
| Queen — Delivery | 13 | 0 | 3 | 16 | 32 |
| Prince — Body language | 0 | 13 | 3 | 16 | 32 |
| Princess — Audience engagement | 4 | 1 | 5 | 10 | 20 |
| **All** | 17 | 14 | 11 | 42 | 84 |

---

## Level 6 — Framing Techniques (the Minister's toolkit)

### 6.1 What each technique is and what "done right" means

| Technique | Stands for | Best used for | Done right (scores high) | Common misuse (scores low) |
|---|---|---|---|---|
| **KWA** | Keyword Approach | Opening any topic; essential for abstract topics, proverbs and loaded terms (e.g. "delimitation", "freebies") | Picks the 1–3 keywords of the topic, defines or interprets each one in plain words, then builds the stance from them | Skipped entirely, or defines words with dictionary lines that lead nowhere |
| **SPELT** | Social, Political, Economic, Legal, Technological | Policy, current affairs, technology and business issues | At least 3 lenses, each with a claim plus a reason or example; lenses chosen for relevance, not forced | Lists all five labels with one shallow line each; recites "S stands for social" |
| **SCAMPER** | Substitute, Combine, Adapt, Modify (magnify/minify), Put to another use, Eliminate, Reverse/Rearrange | Solution-oriented and creative angles: innovation, business problems, abstract topics, "how to fix X" | At least 2 operators producing concrete, original ideas or solutions | Names operators without producing a real idea |
| **POPBEANS** | Person, Object, Places, Beliefs, Events, Actions, Nature, Science | Abstract topics (Blue, Zero, Mirror) and proverbs, to generate varied angles fast | At least 3 lenses giving distinct ideas that connect back to one central interpretation | Jumps between unrelated lenses with no common thread |
| **VAP** | Viewpoint of Affected Parties | Any issue with winners and losers: politics, social, education, business, environment | At least 3 stakeholder groups, including at least one that loses; shows how each is affected before taking a stand | Only the speaker's own group considered; stakeholders named but not analysed |
| **PEEP** | Point, Explain, Example, Point rephrased | Structuring **every** main point, in any topic | Each main point has all four parts; the rephrased point links back to the stance | Points without examples, or examples without a point |
| **STARL** | Situation, Task, Action, Result, Learning | Personal evidence: interview opinion topics, education, social topics, proverbs | All five parts, short Situation, specific Action, measurable Result, explicit Learning tied to the topic | Long story, no Result or no Learning, or the story does not prove the point |

**Layering rule:** a strong 5-minute answer usually stacks techniques:
`KWA (opening) → one or two body frameworks (SPELT / VAP / POPBEANS / SCAMPER) → PEEP for every point → optional STARL as one example → conclusion`.

### 6.2 Recommended techniques per topic category

| Category | Opening | Body (primary) | Body (secondary) | Points | Note |
|---|---|---|---|---|---|
| Interview | Direct stance in one line | VAP | SPELT (T, E) | PEEP | Use one STARL from your own projects or experience as an example; panels want **your** reasoning |
| Technology | KWA | SPELT | VAP | PEEP | Always cover the Legal/ethical lens for AI, privacy and platform topics |
| Current affairs | KWA (context: what is happening and why now) | SPELT | VAP | PEEP | Use dates and numbers only if you are sure of them (else tick RF-A6) |
| Politics & governance | KWA (define the term neutrally) | VAP | SPELT (P, L, S) | PEEP | Take a clear but **conditional** stance; argue from principles and evidence, never from party lines |
| Environment & nature | KWA | SPELT | VAP + SCAMPER for solutions | PEEP | End with a concrete way forward |
| Social | KWA | VAP | SPELT (S, L, E) | PEEP | One STARL or lived example adds credibility; keep it respectful |
| Business & economy | KWA | SPELT (E, T, L) | VAP (employees, employers, consumers, government) | PEEP | SCAMPER works well for "how should companies respond" |
| Education & youth | KWA | VAP (students, parents, teachers, employers) | SPELT | PEEP | STARL from your own college experience is strong evidence |
| Abstract | KWA (literal + symbolic meanings) | POPBEANS | SCAMPER | PEEP | Pick **one** central interpretation and connect every lens back to it |
| Proverbs & philosophy | KWA (literal → metaphorical meaning) | POPBEANS or STARL examples | VAP | PEEP | Always include when the proverb **fails** — that is where insight scores come from |

A different technique choice is allowed if it is **justified by the topic** and executed well; the AI scores fit on reasoning, not on matching this table word for word.

---

## Level 7 — AI-Scored Pillars

The AI evaluator scores each item on a **0–4** scale.

| Score | Meaning |
|---|---|
| 0 | Absent or wrong |
| 1 | Attempted but weak |
| 2 | Adequate — an average college GD answer |
| 3 | Good — clearly above average, minor gaps |
| 4 | Excellent — what a strong placement candidate would say |

The anchors below describe 0, 2 and 4; 1 and 3 sit between them.

### 7.1 👑 King — Content (25 points, 8 items, max 32 raw)

| ID | Item | What the AI checks | 0 | 2 | 4 |
|---|---|---|---|---|---|
| K1 | Clear stance | A position (for, against, or a conditional middle) stated in the first minute and held consistently | No stance, or it changes without explanation | Stance present but stated late or vaguely | Crisp stance early, reinforced in the conclusion |
| K2 | Topic understanding | Understood the real question; key terms defined; for abstract topics and proverbs, a valid and interesting interpretation | Misread the topic or drifted off it | Correct but literal or surface reading | Sharp reading that frames the whole talk |
| K3 | Depth of reasoning | Explains why and how: cause → effect → implication, including second-order effects | Bare assertions, a list of claims | Some reasons, mostly first-level | Layered reasoning with consequences and trade-offs |
| K4 | Evidence and examples | Specific facts, data, cases, current events or personal experience backing each main point | No examples | Generic examples ("many companies…") | Specific, well-chosen examples for most points |
| K5 | Accuracy | No factual errors or misleading claims; uncertain claims are hedged | A clear factual error that weakens the argument | Minor imprecision | Everything checkable is correct |
| K6 | Balance and counter-arguments | Considers the strongest opposing view, then rebuts it or concedes part of it | One-sided | Mentions the other side without engaging | Engages the strongest counterpoint and answers it |
| K7 | Originality and insight | A fresh angle beyond the obvious points everyone makes | Only clichés | One or two less common points | A memorable, original angle that reframes the topic |
| K8 | Value for the audience | A clear takeaway: a solution, recommendation or way forward | No takeaway | A generic takeaway ("we must be careful") | A concrete, actionable way forward |

**King points** = 25 × (K1…K8 sum) ÷ 32

### 7.2 📜 Minister — Framing & Structure (20 points, 7 items, max 28 raw)

| ID | Item | What the AI checks | 0 | 2 | 4 |
|---|---|---|---|---|---|
| M1 | Technique fit | The techniques used suit the topic type (Level 6.2), or a different choice is clearly justified | Wrong or no technique for the topic | Reasonable but not the best fit | Ideal combination for this topic |
| M2 | Technique execution | The chosen techniques are applied fully and correctly, by the "done right" standard in Level 6.1 | Not applied, or labels only | Partly applied (e.g. 2 SPELT lenses, PEEP missing examples) | Fully applied with substance in every part |
| M3 | Natural integration | The technique shapes the content invisibly; no reciting of acronyms | Recites the framework mechanically | Some mechanical moments | Seamless; the listener feels structure, not a template |
| M4 | Opening | Within about 45 s: hook → context or definition (KWA) → stance → roadmap of points | No real opening; starts mid-thought | Two of the four elements | All four, delivered crisply |
| M5 | Body organisation | Distinct points in a logical order with signposting ("firstly", "on the economic side", "the second group affected is…") | Rambling, points blur together | Points identifiable, weak transitions | Clear points, smooth transitions, logical build-up |
| M6 | Conclusion | Summarises the points, restates the stance and gives a way forward, in the last 15–60 s | No conclusion, or it just stops | Restates the stance only | Summary + stance + way forward, ending on a strong line |
| M7 | Plan vs delivery | What was spoken matches the research-notes plan; the time is spread sensibly across points (uses the intro/conclusion marks) | No plan, or plan abandoned | Plan partly followed, or one point eats most of the time | Plan followed; balanced time across points |

**Minister points** = 20 × (M1…M7 sum) ÷ 28

### 7.3 👸 Queen — AI half (6 items, max 24 raw)

The AI listens to the audio and uses the measured metrics. Items Q1–Q3 use the bands in Level 8.

| ID | Item | What the AI checks | 0 | 2 | 4 |
|---|---|---|---|---|---|
| Q1 | Pace | WPM band (Level 8.1), adjusted by listening for rushed stretches | Band score 0 | Band score 2 | Band score 4 |
| Q2 | Fluency | Rounded average of the three fluency bands (Level 8.2), using the AI-corrected filler count | Average 0 | Average 2 | Average 4 |
| Q3 | Pauses | Long-pause band (Level 8.3), adjusted up for clearly purposeful pauses and down for dead pauses where the speaker lost track | Band score 0 | Band score 2 | Band score 4 |
| Q4 | Vocal variety and emphasis | Pitch movement, stress on key words, no monotone or uptalk | Monotone | Some variety | Expressive and well stressed |
| Q5 | Projection and articulation | Steady volume, clear words, no trailing off | Hard to hear or understand | Mostly clear with drops | Clear and projected throughout |
| Q6 | Energy and conviction | The voice sounds convinced and keeps energy to the end | Flat or fading | Steady but neutral | Convinced and energetic to the last line |

### 7.4 👧 Princess — AI half (4 items, max 16 raw)

| ID | Item | What the AI checks | 0 | 2 | 4 |
|---|---|---|---|---|---|
| E1 | Direct address and inclusive language | "you / we / let's", questions to the listener, conversational phrasing | None | Occasional | Frequent and natural |
| E2 | Hooks | Opening hook, rhetorical questions, a short story or a striking fact | None | One weak hook | A strong opening hook plus at least one more |
| E3 | Fair handling of opposing views | The other side is described fairly and answered respectfully | Dismissive or mocking | Acknowledged briefly | Stated fairly, answered with respect |
| E4 | Relatable examples and a listener takeaway | Examples the audience knows, and a takeaway they can use | Abstract only | Some relatable content | Highly relatable, with a clear "what this means for you" |

### 7.5 ✍️ Scribe — Language (5 points, 4 items, max 16 raw)

| ID | Item | What the AI checks | 0 | 2 | 4 |
|---|---|---|---|---|---|
| L1 | Grammar and sentence construction | Tense, agreement, complete sentences (spoken English, so judge errors that hurt clarity or credibility) | Frequent errors that hurt meaning | Some noticeable errors | Clean, correct spoken English |
| L2 | Vocabulary precision | The right word for the idea; domain terms used correctly; no jargon-dumping | Vague or wrong words | Adequate, repetitive vocabulary | Precise, varied, well-chosen words |
| L3 | Concision | No padding, no saying the same thing three ways | Heavy padding and repetition | Some padding | Every sentence adds something |
| L4 | Professional register | Formal but conversational; no slang; respectful terms on sensitive issues | Casual or inappropriate language | Mostly professional | Consistently professional and respectful |

**Scribe points** = 5 × (L1…L4 sum) ÷ 16

---

## Level 8 — Measured-Metric Bands (computed values → 0–4)

These turn the app's measured metrics into scores. Rates are per speaking minute.

### 8.1 Pace (WPM)

| Score | WPM |
|---|---|
| 4 | 130–160 |
| 3 | 120–129 or 161–175 |
| 2 | 110–119 or 176–190 |
| 1 | 100–109 or 191–200 |
| 0 | below 100 or above 200 |

### 8.2 Fluency (three bands, averaged and rounded to the nearest whole score)

| Score | um/uh per min | Real crutch words per min (after AI correction) | Repeats + false starts per min |
|---|---|---|---|
| 4 | ≤ 1.0 | ≤ 2.0 | ≤ 0.5 |
| 3 | ≤ 2.0 | ≤ 4.0 | ≤ 1.0 |
| 2 | ≤ 4.0 | ≤ 6.0 | ≤ 2.0 |
| 1 | ≤ 6.0 | ≤ 9.0 | ≤ 3.0 |
| 0 | > 6.0 | > 9.0 | > 3.0 |

### 8.3 Long pauses (gaps over 2 s between words)

| Score | Long pauses in the take |
|---|---|
| 4 | 0–1 |
| 3 | 2 |
| 2 | 3–4 |
| 1 | 5–6 |
| 0 | 7 or more |

---

## Level 9 — Final Score Formulas

**Manual percentage of a pillar** = sum of my ratings for that pillar's items ÷ (2 × number of its items) × 100
**AI percentage of a pillar** = sum of the AI's item scores ÷ (4 × number of items) × 100

| Pillar | Formula |
|---|---|
| King | 25 × K_sum ÷ 32 |
| Minister | 20 × M_sum ÷ 28 |
| Queen | 20 × (0.5 × Queen manual % + 0.5 × Queen AI %) ÷ 100 |
| Prince | 15 × Prince manual % ÷ 100 |
| Princess | 10 × (0.6 × Princess manual % + 0.4 × Princess AI %) ÷ 100 |
| Scribe | 5 × L_sum ÷ 16 |
| Timekeeper | Duration points + Section points (table below) |
| **Total** | Sum of all seven, rounded to 1 decimal |

### 9.1 Timekeeper (5 points)

| Part | Points | Rule (speaking time = first word to last word) |
|---|---|---|
| Duration | 3 | 4:30–5:15 |
| | 2 | 4:00–4:29 or 5:16–5:45 |
| | 1 | 3:30–3:59 or 5:46–6:15 |
| | 0 | anything else |
| Intro length | 1 | Intro mark exists, intro lasts 15–60 s |
| Conclusion length | 1 | Conclusion mark exists, conclusion lasts 15–60 s |

Missing or invalid hotkey marks score 0 for that part.

### 9.2 Per-pass self-score (shown in the app after each pass)
Pass self-score = sum of that pass's ratings ÷ (2 × number of items in the pass) × 100.
This is a quick progress signal only; it does not feed the total directly (the pillar formulas above do).

### 9.3 Professionalism guardrail
If **RF-C6** is ticked, **or** the AI finds a sweeping remark about a group, a personal attack, or a contested claim presented as settled fact with no support:
- Princess and Scribe are each **capped at 50%** of their maximum.
- The session is flagged `guardrail_triggered: true` in the tracker.

A clear, strong stance on a controversial topic is **not** a violation. Lack of respect or evidence is.

### 9.4 Score bands

| Total | Band | Meaning |
|---|---|---|
| 85–100 | Excellent | Placement-ready; would stand out in a GD or interview |
| 70–84.9 | Strong | Clearly above average; polish specific items |
| 55–69.9 | Developing | Solid base with visible gaps |
| 40–54.9 | Needs work | Several pillars below standard |
| below 40 | Foundation | Focus on one basic habit at a time |

### 9.5 Calibration (self-awareness score)
- **Queen gap** = |Queen manual % − Queen AI %|
- **Princess gap** = |Princess manual % − Princess AI %|
- A gap of ≤ 10 points is well calibrated. If the gap is > 20, the AI names the items where my rating and the evidence disagree most.
- Tracked over time: the gap should shrink as my self-review gets more honest and accurate.

---

## Level 10 — AI Evaluator Output

Each session the evaluator produces two things:

**A. Coaching report (for me to read)**
1. Total score, band, and change from the last session.
2. Pillar table: points, max, and percentage for all seven pillars.
3. Technique verdict: planned vs used vs recommended, with M1/M2 reasoning.
4. Corrected filler count: which candidate fillers were real and which were normal word use.
5. Calibration check: where my ratings and the evidence disagree, with transcript quotes and timestamps.
6. Yesterday's focus: met / partly / not met, with evidence.
7. Two strengths and two weaknesses, each with a quoted transcript line.
8. **One** focus for tomorrow plus one concrete drill.
9. A 3-line summary.

**B. Tracker record (for the tracker artifact)** — one JSON object with these fields:

| Field | Content |
|---|---|
| `schema_version` | `1` |
| `session_number`, `date` | From the report |
| `topic_id`, `topic`, `category` | From the report |
| `technique.planned` | List of techniques from the plan line |
| `technique.used` | Techniques the AI detected |
| `technique.recommended` | From Level 6.2 |
| `technique.fit`, `technique.execution` | M1 and M2 scores (0–4) |
| `scores.total`, `scores.band` | Final total and band |
| `scores.<pillar>` | For each pillar: `points`, `max`, `pct`, plus `manual_pct` and `ai_pct` where they apply |
| `items.manual` | Every manual rating by ID (A1…C11) |
| `items.ai` | Every AI score by ID (K1…K8, M1…M7, Q1…Q6, E1…E4, L1…L4) |
| `metrics` | `wpm`, `um_uh_per_min`, `real_crutch_per_min`, `repeats_false_starts_per_min`, `long_pauses`, `speaking_seconds`, `intro_seconds`, `conclusion_seconds` |
| `red_flags` | List of ticked red-flag IDs |
| `calibration` | `queen_gap`, `princess_gap` |
| `guardrail_triggered` | `true` / `false` |
| `strengths`, `weaknesses` | Two short strings each |
| `weak_item_ids` | The 3 lowest-scoring item IDs this session |
| `focus` | `text`, `drill`, `item_ids` (the items the focus targets) |
| `previous_focus_met` | `yes` / `partly` / `no` / `n/a` |

---

## Level 11 — Tracking Improvement Over 150 Sessions

### 11.1 What the tracker shows

| View | How it is computed |
|---|---|
| Total score trend | Every session + 7-session rolling average |
| Pillar trends | Pillar % per session + 7-session rolling average, one line per pillar |
| Baseline | Average of sessions 1–5; all progress is shown as change from the baseline |
| Weak categories | Category average total vs overall average; **weak** if ≥ 5 points below the overall average across ≥ 3 sessions |
| Technique mastery | Average M1 and M2 per technique used; **mastered** when the average of the last 5 uses is ≥ 3.5 |
| Weakest items | The 5 items with the lowest average over the last 10 sessions (manual and AI items together, as a % of their max) |
| Red-flag frequency | How often each red flag was ticked in the last 10 sessions |
| Calibration | Queen and Princess gaps over time |
| Focus follow-through | Share of sessions where the previous focus was met or partly met |
| Fluency metrics | um/uh per min, real crutch words per min, WPM, long pauses, per session |
| Topic coverage | Topics done / 150, and per category |

### 11.2 Five-month roadmap (about 30 sessions a month)

Targets are starting points; after the baseline (sessions 1–5) the AI may suggest adjusting them by up to ±10 points.

| Month | Sessions | Main focus | Targets by the end of the month |
|---|---|---|---|
| 1 — Foundation | 1–30 | Fluency and basic structure: fewer um/uh, KWA opening, PEEP points, a real conclusion | um/uh ≤ 4/min · Timekeeper ≥ 3/5 · Total ≥ 50 |
| 2 — Voice | 31–60 | Queen: pace, pauses, emphasis, vocal variety, sentence endings | um/uh ≤ 2.5/min · Queen ≥ 65% · Total ≥ 58 |
| 3 — Presence | 61–90 | Prince: eye contact, purposeful gestures, stillness, composed start and finish | Prince ≥ 70% · no nervous-habit red flags in 5 sessions in a row · Total ≥ 65 |
| 4 — Framing | 91–120 | Minister and King: right technique per category, depth, counter-arguments | Minister ≥ 75% · technique fit ≥ 3 in 80% of sessions · every category tried at least twice · Total ≥ 70 |
| 5 — Integration | 121–150 | Everything together under pressure; Princess and closing impact | Total ≥ 75 · no pillar below 60% · calibration gaps ≤ 10 |

**Optional pressure drills for Month 5** (log them in the general notes): cut research to 1:00 for some sessions; re-do a weak-category topic from the first months and compare the scores.

---

## Level 12 — Evaluator Prompt

Paste this into the evaluator chat together with this file, the session report (.md) and the audio file.

**▼ START COPYING ▼**

```
You are the evaluator for my SpeakMirror speaking practice. Attached: MARKING_SCHEME.md (the rubric), today's session report (.md) and the session audio.

Follow MARKING_SCHEME.md exactly:
1. Listen to the full audio and read the full transcript before scoring.
2. Score every AI item (K1–K8, M1–M7, Q1–Q6, E1–E4, L1–L4) on 0–4 using the anchors in Levels 7–8. Use the metric bands in Level 8 for Q1–Q3.
3. Correct the candidate filler count: decide which candidate fillers were real fillers and which were normal word use. Use the corrected count for the Q2 fluency band.
4. Read the technique plan (first line of the research notes). Compare planned vs used vs recommended (Level 6.2) and justify M1 and M2.
5. Take my manual ratings from the report as given. Do not change them. Use my notes only as evidence and for coaching.
6. Calculate every pillar and the total with the Level 9 formulas. Apply the guardrail (Level 9.3) if it is triggered. Show the arithmetic briefly.
7. Run the calibration check (Level 9.5). Where my rating and the audio or transcript disagree, quote the line with its timestamp.
8. Judge yesterday's focus as met / partly / not met with evidence.
9. Write the coaching report in the order of Level 10 A. Give exactly ONE focus for tomorrow and one concrete drill.
10. Then output the tracker record (Level 10 B) as one valid JSON object inside a json code block, with every field present (use null where a value does not exist).

Rules: be direct and specific; quote exact transcript lines when you criticise; no generic advice without saying how; never invent facts about my video; judge controversial stances on reasoning, evidence and respect, not on which side I took.
```

**▲ STOP COPYING ▲**

---

## Level 13 — Changes Needed in SPEC v2 (for Antigravity)

1. **Rating scale flips to positive:** 0 Missing / 1 Partly / 2 Strong, higher is better. The SegmentedRating colours swap (0 → tally tint, 1 → amber, 2 → done).
2. **Checklists replaced** by the 42 items in Levels 3–5, each tagged with its pass and pillar, plus the red-flag tick boxes and per-pillar notes boxes per pass.
3. **Self-score formula** per Level 9.2 (replaces the red-flag formula in Section 10).
4. **Report template** adds: technique plan line, manual % per pillar (Queen, Prince, Princess), ticked red flags per pass, notes per pillar per pass.
5. **Section 20 coach prompt** is replaced by the Level 12 evaluator prompt.
6. **Research notes:** the first line is the technique plan (Level 1.2); show the format as the placeholder.
7. **Topics:** 10 categories and no-repeat shuffle (each topic once before any repeats), from the topic-bank update.
