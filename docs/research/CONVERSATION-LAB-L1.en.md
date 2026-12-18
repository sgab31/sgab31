# Local dialogue state and controlled recovery: L1 experiment

**Stéphan Gabrielli · SGA Conversation Lab**  
Experimental stage, December 18, 2026. Source revision 45837ab17a33d4f200f687443730046f51041770 (local 0.4 bundle).

A conversational assistant should respect corrections, local question closure, refusal and explicit termination. The laboratory isolates these behaviours from language-model interpretation. L1 explores whether a small, explicit, provider-independent state model and transactional local journal can preserve conversational semantics across an interruption.

The controller receives manually annotated dialogue events, not automatically inferred intent. A SQLite journal separates generation from recorded delivery. The visible state is projected only from delivered turns. A repeated identical request with the same session and turn identifier reuses the saved result; changed content with that identifier is rejected.

## Reproduced checks

On Linux with Python 3.12.16, no third-party packages or external model calls:

| Check | Result |
|---|---:|
| Legacy unit tests | 8/8 |
| Pilot and L1 unit tests | 17/17 |
| R01–R03 development scenarios | 10/10 |
| S development dialogues | 10/10 |
| External model calls | 0 |

These are related development checks, not independent evidence of natural-language understanding or general intelligence. The interruption is simulated locally before recorded delivery. End-to-end network acknowledgement, real-model extraction, Windows validation and human-rated naturalness remain untested.

The next experiment (L2) will compare history-only dialogue with explicit state extracted from text, using held-out pairs and matched model settings. The protocol will measure incorrect references, reactivated corrected facts, unnecessary questions, refusal compliance, task success, cost, latency and blind human ratings.

No real user transcripts are required or included in this report. The research code's publication and licensing remain to be finalized.

See the [full French experimental report](CONVERSATION-LAB-L1.fr.md) for the architecture, three research threads, protocol and limitations.
