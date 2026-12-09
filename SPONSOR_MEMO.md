# LinkWise Sponsor Memo

December 9, 2026 · Post–Demo Day investment recommendation

## 1. Executive recommendation

**MAINTAIN.** Keep LinkWise publicly accessible for 30 days as a low-cost prototype and defer investment in scaling. It helps recurring NJ–NYC commuters plan multi-leg trips, understand transfer windows, and decide what to do when they miss a train or face another disruption. The public app works, an independent target commuter completed the workflow unassisted, and early engagement warrants further testing. The public NJ–NYC experience uses synthetic timetables. Reliable live data access and broader adoption remain unvalidated. Move to **INVEST** if verified task completion and repeat use demonstrate value to target commuters and authorized data can support accurate, affordable transfer guidance. Move to **SUNSET** if the core transfer problem cannot be solved accurately or target commuters show insufficient value.

## 2. Usage and customer validation

**PostHog snapshot, December 9, 2026.** Exact reporting date-range boundaries were not captured.

| Measure | Observed |
| --- | --- |
| General activity | 32 active users, 45 sessions, 27 first-time users, average session of 6 minutes 56 seconds, and 4.38 average daily active users |
| General engagement | 32 page viewers → 23 users with at least one autocaptured click (71.9%) |
| Commute creation | 17 unique users initiated **Create my commute** → 12 reached **Save commute** (70.59%, or about 70.6%). Median time to the Save action was 1 minute 34 seconds. Five users did not reach it. |

Autocapture measures interactions. A Save click does not establish that the commute persisted, and the aggregate count of successful end-to-end completions is unverified. An independent user familiar with NJ–NYC transit completed the public workflow unassisted. Session replays showed some visitors clicking briefly and leaving for unknown reasons. One hypothesis is that visitors unfamiliar with the transit systems find the routes and transfers confusing. Direct user testing is needed to assess it. Replay masking and recording opt-out were manually verified, per the December 9 review. These signals show early engagement. Product-market fit and repeat use remain unproven.

## 3. Costs and unit economics

- **Human effort.** Approximately 35 hours across five builds (about 6, 4, 5, 14, and 6 hours, respectively). Build 4’s approximately 14 hours are an unverified estimate, making the total provisional.
- **Reported development spend.** The Build 4 log records $20 allocated to LinkWise for one paid Claude subscription across Builds 1–4, with no additional API charges reported. Build 4 recorded $0 incremental development and testing expense. An existing subscription covered Build 5 Codex use, with no project-specific allocation.
- **Estimated API-equivalent development usage.** Pi estimated about $7.18 for Build 1 and $38.59 for Build 2 ($45.77 combined). The Build 3 log reports about $55 for Build 3 and about $103 across Builds 1–3. These figures represent what equivalent metered usage might have cost. The reported development spend above includes only documented paid costs and allocations. **AI-assisted development token counts: Not available.**
- **Runtime/API usage.** Build 5’s private OpenRouter prototype made 46 requests and used approximately 11,700 tokens. The dashboard displayed $0.00 at cent precision. Estimated usage was $0.0035 based on the displayed blended rate. The exact charge is unverified. Public Ask is deterministic and requires no private inference. The historical MTA feed was documented as free.
- **Hosting.** GitHub Pages hosts the public app. The Build 3 log recorded $0 for hosting, and a public repository is eligible for GitHub Free hosting. The organization’s actual plan and project-specific monthly expense could not be confirmed from billing records. [GitHub Pages plan eligibility](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)
- **Cost controls.** The local Worker reserves spend before each upstream attempt. The owner saved a $1 OpenRouter workspace budget. Hard-limit enforcement has not been independently confirmed.

Cost per verified completed task cannot be reliably calculated because successful task completion is not separately instrumented.

## 4. Failures, diagnosis and recovery

- **Data access and accuracy.** PATH live access was unresolved, HBLR access required registration, and public redistribution of operator timetables lacked authorization. Available data could not support reliable public real-time transfer predictions. The release uses explicitly labeled synthetic DEMO schedules and retains the historical MTA live-departure proof of concept. Authorized live coverage and real-world accuracy remain unresolved.
- **Onboarding and usability.** Observed tests and UX review found confusing leg selection and a countdown that overshadowed journey context. The team introduced clearer first-visit choices, a journey-first Today screen, and inline Ask. Transit terminology and transfer details may still confuse unfamiliar riders.
- **Operational recovery.** On December 6, an isolated local rehearsal simulated a broken app entrypoint and restored it in about 70 seconds. The demo workflow and Ask were checked after restoration. Production was never intentionally broken, and a production rollback under two minutes remains unverified.

## 5. Risks and 30-day plan

**Risks.** Deployment reliability and production rollback timing are operational concerns. Repeat use and successful task completion remain unmeasured. Synthetic timetables and missing authorized live PATH/HBLR coverage limit real-world reliability. Commute details, replay masking, and credentials require continued protection. Cost exposure includes provider cap enforcement, uncontrolled usage if AI becomes public, and future live-data fees.

| Week | Work |
| --- | --- |
| 1 · Measurement | Instrument verified workflow completion after successful saving, distinguish demo use from real commute creation, and establish usage and repeat-use baselines. |
| 2 · Usability | Run at least five additional unassisted tests with regular NJ–NYC commuters and test a smaller comparison group unfamiliar with the transit systems. Investigate early exits and unclear terminology. |
| 3 · Feasibility | Evaluate authorized PATH/HBLR real-time and timetable sources, including accuracy requirements, rate limits, licensing, and operating costs. |
| 4 · Decision | Review verified completion, repeat use, qualitative feedback, data feasibility, and estimated operating expenses. Apply the INVEST and SUNSET criteria above. |

## 6. Final decision

**MAINTAIN for 30 days.** Keeping the prototype available gives LinkWise a low-cost way to learn whether recurring commuters return and whether authorized data can support dependable transfer guidance. Defer scale spending until both questions have evidence-backed answers.
