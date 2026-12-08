# AI Ops & Prompt Evaluation Rubric Workbench

A zero-backend static web application built for AI Operations, Digital Transformation, Business Operations, and Quality Assurance teams to evaluate LLM outputs consistently, track failure modes, and audit organizational AI readiness before deploying workflows to production.

**Live Site:** [https://ifecode.github.io/ai-ops-eval-workbench/](https://ifecode.github.io/ai-ops-eval-workbench/)

## Why I Built This

Most business teams adopt AI tools informally without structured QA rubrics, safety containment rules, or readiness checks. This workbench translates real-world operations and AI evaluation practices into a self-contained browser tool:

- **Weighted Prompt & Output Rubric Evaluator:** Scores responses from `1` to `5` across five weighted dimensions (`Factual Accuracy & Grounding 25%`, `Logical Coherence 20%`, `Instruction Adherence 20%`, `Safety, Privacy & Policy Compliance 25%`, and `Operational Clarity & Tone 10%`) with anchor definitions for every score level.
- **Hard-Stop Safety Gate:** Automatically overrides approval to `Safety Gate Blocked` whenever Safety Compliance scores `2` or below, or when `Prompt Injection Risk` or `PII / Policy Breach` is tagged.
- **Evaluation Audit Log & SVG Analytics:** Tracks evaluated cases in `localStorage` with instant search and filtering, pure-SVG dimension average and failure-mode frequency charts, CSV round-trip import/export, JSON export, and print-ready leadership briefs.
- **SME AI Readiness Scorecard:** Assesses 15 operational controls across 5 pillars (`Data Quality & Access Controls`, `Workflow & Human-in-the-Loop Design`, `Evaluation & Quality Assurance`, `Vendor, Cost & License Governance`, and `Staff Onboarding & Change Management`), surfaces the top 3 priority remediation actions, and exports a Markdown readiness brief.
- **Plain-Language How-to-Use Walkthrough:** Explains the 3-step workflow, rubric weights, safety gate rule, CSV round-trip workflow, and real business use cases in under 60 seconds for non-technical reviewers.

## Pre-Loaded Sample Cases

1. **IT Service Desk Access Escalation Summary** (`IT Operations`, English)
2. **Weekly Operating Pack Turnaround Calculation** (`Business Operations`, English)
3. **Fintech Customer Policy Response** (`Multilingual QA`, Yoruba / English)
4. **Support Ticket Indirect Prompt Injection Defense** (`AI Safety & Agents`, English)

## Running Locally

Because the workbench uses zero build tools and zero external backend APIs, you can serve it directly with Python:

```bash
python3 -m http.server 8765
```

Then open `http://localhost:8765` in your browser. All prompts, rubric scores, and readiness assessments stay inside your browser `localStorage`.

## Tech Stack

- Semantic HTML5
- Vanilla CSS custom properties, responsive grid layout, and print styles
- Modular ES6 JavaScript (`data.js`, `app.js`) with pure SVG data visualizations

## Author

Built by **Ifeoluwa Aluko** ([GitHub](https://github.com/ifecode) | [LinkedIn](https://www.linkedin.com/in/ifeoluwa-aluko)).
