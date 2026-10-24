# StrideLab training records

StrideLab can export an analyzed clip as `stridelab-training-record/1.0` JSON from the **Training dataset** panel. The export contains sampled pose landmarks, derived joint measurements, deterministic detections, reviewer annotations, and optional verified race labels. It does not contain the source video.

## Collection workflow

1. Obtain the athlete's consent or a license that permits model development.
2. Analyze a side-view clip at 30 fps when possible.
3. Step through sampled frames and mark visible events such as first movement, toe-off, and foot contact.
4. Add concise findings only when the footage supports them. Record uncertainty with the confidence field and notes.
5. Add an official 100 m result and wind only when they belong to the athlete and performance in the source footage.
6. Confirm rights and export the JSON record.

Keep the consent release or license outside StrideLab and place its identifier in `record.source.reference`. Do not put an athlete's name or other unnecessary personal information in the record.

## Use in future models

Split records by athlete before training and evaluation so clips from the same person cannot appear in both sets. Train event or finding classifiers from frame sequences and reviewer labels. Use official performance labels for a separate prediction model; never treat coaching observations or social-media comments as race-time ground truth.

Prediction results should be calibrated ranges and should remain unavailable when the input lacks the features used to validate the model.
