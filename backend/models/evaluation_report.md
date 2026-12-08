# ReWear AI — Model Evaluation Report

> **Status: Evaluation Not Performed Yet**
> Generated (UTC): 2026-12-06 08:32:47 UTC

No evaluation metrics are reported because the prerequisites for real evaluation are not yet satisfied:

- Trained model file not found at `models\rewear_model.pth`.
- Held-out test dataset is not ready in `datasets\processed\test` (issues: No supported image files found in datasets\processed. Add your clothing images to backend/datasets/raw/<CLASS>/ and run `python preprocess_dataset.py --mode raw`, or place pre-split images directly in backend/datasets/processed/{train,validation,test}/<CLASS>/.).

## Current Dataset Status

- **Dataset Directory:** `datasets\processed`
- **Total Supported Images Found:** 0

| Split | GOOD | MINOR_DAMAGE | SEVERE_DAMAGE |
| --- | ---: | ---: | ---: |
| `train` | 0 | 0 | 0 |
| `validation` | 0 | 0 | 0 |
| `test` | 0 | 0 | 0 |

## Expected Trained Model Path

- `models\rewear_model.pth` (currently **missing**)

## How to Generate Real Evaluation Results

1. Add your labeled clothing images to `backend/datasets/raw/{GOOD,MINOR_DAMAGE,SEVERE_DAMAGE}/` (or directly into `backend/datasets/processed/{train,validation,test}/`).
2. Run `python preprocess_dataset.py --mode raw` (or `--mode organized`).
3. Train the model: `python train.py --data-dir datasets/processed --out-dir models`.
4. Run evaluation: `python evaluate.py --data-dir datasets/processed --model models/rewear_model.pth`.
