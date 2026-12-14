# Mhalgi Nagar field-cycle data

This CSV contains the 26 cycle rows reported for Approach 1 at Mhalgi Nagar Square, Nagpur, in the supporting spreadsheet for Mattungal and Vanajakshi (2025).

## Fields and collection context

- `cycle`: sequential signal cycle number. The article reports a 125-second cycle length and a 10:00–11:00 AM observation period; it does not provide wall-clock timestamps for each row.
- `approach_demand_veh_per_hour`: approach demand rate reported for that cycle, in vehicles per hour. These values are not raw vehicle counts per cycle.
- `average_delay_s_per_pce`: average delay reported in seconds per passenger-car equivalent (PCE).

The selected approach had a 32-second green phase. The iRASTE Nagpur report lists the site at 21.10766° N, 79.11961° E (Table 4.4, [PDF page 105](https://www.inai.ai/img/docs/iraste-nagpur/iRASATE-Detailed-Report.pdf#page=105)). Survey date is not specified in the paper. The data can inform a future local intersection study, but the site is outside the current mapped traffic-network extent, so it is not a validation set for the current simulation.

## Source and reuse

- Mattungal, V. S., and L. D. Vanajakshi. “An analytical delay model for multi-class and lane-free traffic condition.” *PLOS ONE* 20(2), 2025. https://doi.org/10.1371/journal.pone.0319325
- Supporting data: https://doi.org/10.1371/journal.pone.0319325.s001
- The article is open access under CC BY. Credit the authors and source when reusing this extract.

This is a direct transcription of the study's supporting spreadsheet. No timestamps or per-cycle counts have been inferred.


The report's full survey-location coordinate inventory and survey flags are in [`iraste_survey_locations.csv`](iraste_survey_locations.csv). Recompute nearest-road coverage against the current traffic network with:

```bash
python simulation/traffic/scripts/audit_survey_coverage.py
```

The audit uses local point-to-LineString distances and reports 10 m, 25 m, and 50 m proximity counts. Proximity is only a screening result; it does not prove the surveyed approach is represented by the matched edge.
