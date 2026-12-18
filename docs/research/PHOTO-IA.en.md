# Local semantic photo search: model selection and CPU optimization

**Stéphan Gabrielli / STE-PHOTO-IA** — Public research summary of internal experiments, October 23–28, 2026. The measurements below are reported by the original project; they have not been independently rerun for this publication.

The prototype indexes permitted copies of RAW and JPEG photographs, searches by text or image, protects the source files and avoids dependence on a remote photo-processing service.

A benchmark of 178 images and 24 French/English queries compared SigLIP2, Sentence CLIP and three reciprocal-rank fusions. On the final evaluation, SigLIP2 achieved macro P@5 0.733, P@10 0.608 and R@10 0.613; Sentence CLIP achieved 0.467, 0.325 and 0.405. All tested fusions performed worse than SigLIP2 alone. The operational threshold was adjusted after evaluation and needs independent validation.

A CPU-only pipeline benchmark on an Intel Core i5-4440 compared a batch of six with one preparation worker (0.7469 images/s), early resizing with a batch of twelve and one worker (0.8754 images/s), and the latter with two workers (1.3779 images/s). The final configuration preserved all 178 input tensor hashes and 24 text top-ten rankings in the reported experiment. An isolated OpenVINO experiment found no convincing performance improvement on this machine and was not integrated.

G2 reported 178/178 indexed photos, no failures, zero recalculations on the second pass, and unchanged source hashes. The local pipeline remains a prototype; these results neither establish general superiority nor predict throughput for an entire cold photo library. Raw data and individual rankings remain private.

Potential open-source contributions: interchangeable source/backend contracts, incremental indexing and recovery safeguards, evaluation tooling and benchmarks. Code extraction and licensing need a separate review.

[Full French report](PHOTO-IA.fr.md)
