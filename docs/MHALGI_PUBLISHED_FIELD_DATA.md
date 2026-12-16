# Mhalgi Nagar published field-data reference

## Dataset

`data/traffic/reference/mhalgi_study_site_1_observed_cycles.csv` transcribes the 26 cycle-level observations for Approach 1 at Mhalgi Nagar Square from the PLOS ONE supporting workbook. The columns preserve the workbook's measures: approach demand in vehicles per hour and average delay in seconds per PCE.

The study describes data collected from video footage during 10:00–11:00 in the morning peak. Across the 26 cycles, the reported demand ranges from 2,275 to 4,493 vehicles/hour, and average delay ranges from 33.24 to 48.93 seconds/PCE. These summary ranges are calculated from the published rows.

The article reports a 125-second fixed-time signal cycle and green durations of 32, 25, 35, and 25 seconds for Approaches 1–4. The article's simulation sheet also lists a 2-second amber input. That amber value is a simulation input and is not evidence of an observed field phase plan.

## Provenance

The source is Mattungal and Vanajakshi, “An analytical delay model for multi-class and lane-free traffic condition,” PLOS ONE 20(2), e0319325 (2025), [doi:10.1371/journal.pone.0319325](https://doi.org/10.1371/journal.pone.0319325). The authors state that Mhalgi data were extracted from video footage collected during development of Indo-HCM. See the article's Study site, data, and preliminary analysis section, Table 1, and Supporting Information S1, [Collected data from the field and data used in the simulation](https://journals.plos.org/plosone/article/file?id=10.1371/journal.pone.0319325.s001&type=supplementary). The paper is open access under CC BY. This transcription was checked against the supplementary workbook on 2026-12-15.

## Observed delay baseline

The 26 published cycles have a mean approach demand of 3,325.27 vehicles/hour, a mean delay of 42.16 seconds/PCE, and a median delay of 43.07 seconds/PCE. A constant predictor that uses the mean of the other 25 cycles for each held-out cycle yields a mean absolute error of 4.12 seconds/PCE and a root mean squared error of 4.73 seconds/PCE.

These errors describe a simple reference within the same one-hour observation period. Neighboring cycles can share traffic conditions, so this comparison cannot establish performance on another day or approach. Once a candidate SUMO run can be matched to these observations, report the number of matched cycles, signed mean error (simulation minus observation), mean absolute error, and root mean squared error in seconds/PCE. Establish how vehicles are converted to PCE and how the approach delay is measured before scoring. If the candidate outputs can only be matched in aggregate, report the aggregate comparison and omit cycle-level errors.

## Appropriate use

This is a reference dataset for a future, separately evaluated Mhalgi intersection benchmark. It is not a citywide traffic dataset and is not training data for the current per-road congestion classifier. The observations cover one approach and one study period. The published approach labels do not provide a georeferenced SUMO connection map, permitted-movement matrix, or complete signal phase sequence and intergreen plan.

Do not change production route demand, signal configuration, or model outputs using this file alone. Before running an intersection calibration, map all four study approaches to directed SUMO connections at the candidate junction, verify which movements run together, establish the controller's full phase sequence and intergreen intervals, and reconcile the study's demand and delay definitions with SUMO's outputs. Keep any candidate calibration separate from the production baseline until those checks and a documented comparison pass.
