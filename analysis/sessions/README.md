# Your recordings go here

Move both files of each recording from your Downloads folder into this
folder:

```
fingertip_YYYYMMDD_HHMMSS_frames.csv
fingertip_YYYYMMDD_HHMMSS_meta.json
```

Keep the two together and do not rename one without the other. The loaders
find the second file from the name of the first.

Sub-folders are fine, for example one per person or per day. In Python,
`find_sessions("../sessions")` lists every recording in here, oldest first.

Everything in this folder except this page is left out of version control
(see `.gitignore`), so recordings of real people are not uploaded by accident
if the project is ever put on GitHub.
