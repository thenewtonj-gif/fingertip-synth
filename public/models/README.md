# The hand model

`hand_landmarker.task` in this folder is what the tracker has "learned": a
file of numbers that turns a camera picture into 21 points per hand. The app
loads it from here when you click Start, so the instrument works without an
internet connection.

| | |
|---|---|
| File | `hand_landmarker.task` |
| What it is | MediaPipe Hand Landmarker (full), float16. Two models in one file: one finds palms, one places the 21 points. |
| Made by | Google, as part of MediaPipe |
| Size | 7,819,105 bytes (about 7.8 MB) |
| SHA-256 | `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1` |
| Downloaded from | https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task |
| Licence | Apache License 2.0, according to its model card |
| Model card | https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full |
| Guide | https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker |

## If the file is missing or damaged

The app says so when you click Start. Download it again from the address in
the table and save it in this folder under exactly this name. In Terminal,
from the project folder:

```
curl -L -o public/models/hand_landmarker.task https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
```

To check that the download is complete, compare its fingerprint with the
SHA-256 in the table:

```
shasum -a 256 public/models/hand_landmarker.task
```

## What the model card says about its limits

Worth knowing before using the numbers for measurement:

- It is made for hands that are clearly visible to a phone camera or webcam.
- Blur, low light, a noisy camera and fingers hiding each other all make the
  points less accurate. The error is largest at the fingertips.
- Gloves, objects held in the hand and heavy decoration are outside what it
  was made for.
- Its makers rule out using it for decisions on which a human life depends.

## Using a different model

A newer or different hand model can be dropped in here. Change the file name
in `src/settings/settings.ts` (under `tracking`) and note the change in the
session info, which is written in `src/main.ts` (`sessionFacts`). The saved
data format does not change as long as the model gives the same 21 points.
