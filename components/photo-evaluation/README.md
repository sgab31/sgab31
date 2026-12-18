# Photo IA — ranking evaluation component

Original ranking evaluation and complementarity logic from STE-PHOTO-IA, isolated from the application and model inference. This permits testing ranked results, weighted reciprocal-rank fusion, Spearman correlation, threshold calibration, explicit held-out evaluation and immutable SQLite index reads. The included 24 bilingual query cases are research prompts, not user data. Their original project labels are retained as an example; this is not yet a generic configurable evaluation library.

Use Python and NumPy (the parent project uses Python 3.14; this isolated module was tested with 3.12). From this folder:

```bash
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
```

All test assets are synthetic. Do not equate these tests with a rerun of the model benchmarks. The original CLI-default test is deliberately omitted because this extraction has no model CLI. MIT for the extracted original code. Candidate version 0.1.0. No claim about the license of the original application or model weights.
