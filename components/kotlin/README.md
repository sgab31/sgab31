# SGA standalone Kotlin components — publication candidates

Four isolated JVM modules extracted from local project snapshots (see PROVENANCE.json). MIT-licensed release candidates (0.1.0), locally build-tested; subject to final provenance review. Source files are copied verbatim except Par ici contracts split into pure declarations; Kotlin source layout and Gradle integration are adapted. No Android app, native audio libraries, raw photo data, user dictionaries or network credentials.

| Module | Scope | Known limitations |
|---|---|---|
| aplat | Difference between four measured heights and their maximum | Mathematical example only; not a vehicle leveling or safety instruction. No validation of measurement accuracy, load, non-finite inputs, slopes or equipment. |
| intono-dsp | YIN-style pitch estimation, temporal stabilization, MIDI conversions | Single pitch, thresholds and confidence heuristic; no proof on real recorded voices, polyphony or clinical use. |
| par-ici-route | Endpoint-preserving nearest-neighbor and 2-opt heuristic | Local planar approximation, not road routing, mode ignored, not guaranteed optimal, inappropriate for long/global routes or unusual coordinates. |
| synflow-gesture | Distance-filtered anchors and angle-based turn detection | Works on one pre-segmented pointer stream; not a word decoder or complete keyboard. No real user traces. |

Java 17, Gradle compatible with Kotlin 2.0.21. Run `gradle test` from this folder, or use a verified existing Gradle wrapper with `-p <absolute-path-to-this-folder> test`. Original tests transferred. On the author’s Windows PC, Gradle 8.7 ran the test task successfully on 18 December 2026: BUILD SUCCESSFUL, 16 actionable tasks executed. The count of individual tests was not captured; no independent cloud rerun is claimed. The existing Gradle dependencies must be available locally or retrieved through the usual trusted registries.

For release: confirm provenance rights, assess additional edge cases, choose repository and publish from this filtered snapshot, without copying private project history.

Provenance verification: fourteen verbatim Kotlin files match the collected local snapshots by SHA-256. Two adapted declarations in par-ici-route (GeoPoint.kt and Contracts.kt) isolate the domain interfaces from app-specific dependencies. The parent working trees for InTono, Par ici and SynFlow were dirty when collected: the base revision identifiers are not immutable release snapshots.
