# Late Slam COE Analysis Report
## Night Shift Performance Review | May 3-5, 2026

---

## Executive Summary

Across 17 COE entries spanning May 3-5, 2026, the network experienced **61,034 total late slam units** across 9 facilities. This analysis identifies recurring patterns, root causes, and recommends a focused point of action for leadership review.

---

## Key Metrics Overview

| Facility | Date | Late Slams | Primary Category | Root Cause |
|----------|------|-----------|-----------------|------------|
| ORF3 | 05/05 | 6,262 | Execution | Ship Dock |
| DCA1 | 05/05 | 5,635 | Mechanical | Ship Sorter |
| EWR9 | 05/05 | 3,701 | Execution | Staffing |
| RIC4 | 05/05 | 3,472 | Execution | Dwell Mgmt |
| JFK8 | 05/05 | 2,629 | Execution | Ship Dock |
| ORF4 | 05/05 | 2,275 | Mechanical | Ship Sorter |
| EWR4 | 05/04 | 2,182 | Execution | Ship Dock |
| LGA9 | 05/05 | 2,005 | Execution | Dwell Mgmt |
| EWR9 | 05/04 | 3,741 | Execution | Staffing |
| SYR1 | 05/04 | 3,080 | Execution | Ship Dock |
| ORF3 | 05/04 | 3,832 | Mechanical | Ship Sorter |
| ORF3 | 05/04 | 3,864 | Execution | Staffing |
| DCA1 | 05/04 | 3,558 | Execution | Rate Perf |
| ORF4 | 05/04 | 2,051 | System/Software | Software Error |
| EWR9 | 05/03 | 5,092 | Execution | Staffing |
| SYR1 | 05/03 | 3,779 | Execution | Ship Dock |
| LGA9 | 05/03 | 4,782 | Execution | Ship Dock |
| DCA1 | 05/03 | 4,714 | Execution | Rate Perf |

---

## Root Cause Distribution

### By Category
- **Execution**: 13 events (76%) — 52,346 units
- **Mechanical**: 3 events (18%) — 11,742 units
- **System/Software**: 1 event (6%) — 2,051 units

### By Root Cause
| Root Cause | Events | Total Units | % of Total |
|-----------|--------|-------------|-----------|
| Ship Dock Performance | 7 | 30,420 | 49.8% |
| Staffing (HC lower/not matching plan) | 4 | 16,398 | 26.9% |
| Ship Sorter (Mechanical) | 3 | 11,742 | 19.2% |
| Dwell Management | 2 | 5,477 | 9.0% |
| Rate Performance (Pick) | 2 | 8,272 | 13.5% |
| Software Error | 1 | 2,051 | 3.4% |

---

## POINT OF FOCUS: Ship Dock Performance & Recirculation Management

### Why This Is the Priority

Ship Dock Performance is the single largest contributor to late slams, appearing in **7 of 17 COEs (41%)** and accounting for **30,420 missed units**. The pattern is consistent across multiple facilities and dates, indicating a systemic issue rather than isolated incidents.

### The Recurring Pattern

```
High Recirculation → Elevated Scanned/WIP → Capacity Loss → Late Slams
```

**Evidence across sites:**

1. **SYR1 (05/03)**: SS recirc peaked 100%, averaged 13% — 3,779 misses
2. **SYR1 (05/04)**: SS recirc peaked 38%, dock understaffed by -27 HC — 3,080 misses
3. **JFK8 (05/05)**: SS recirc averaged 22%, spiked to 83% — 2,629 misses
4. **ORF3 (05/05)**: AR Mezz recirc peaked 16%, SS recirc averaged 27% (max 53%) — 6,262 misses
5. **EWR4 (05/04)**: Flats recirc averaged 15.87% (max 63.88%) — 2,182 misses
6. **LGA9 (05/03)**: Scanned spiked to 7k, no cart trailers for 4 hours — 4,782 misses

### Contributing Factors

| Factor | Frequency | Impact |
|--------|-----------|--------|
| Dock understaffing to plan | 5/7 events | Reduced throughput at slam/sort |
| Water spider understaffing | 3/7 events | Container build delays |
| Directed palletize understaffing | 3/7 events | Stage congestion |
| Flats/SS mechanical jams | 4/7 events | Recirc spikes |
| Lack of cart trailers/containers | 2/7 events | Inability to close containers |

---

## Secondary Focus Areas

### 1. Pick Staffing Deviations (4 events, 16,398 units)

EWR9 is a repeat offender:
- **05/03**: -31 HC under plan until 19:55 → 5,092 misses
- **05/04**: -31 HC under plan until 19:55 → 3,741 misses  
- **05/05**: -16 HC under plan until 19:15 → 3,701 misses

**Pattern**: Site consistently comes into shift significantly under planned pick HC in P1, causing early capacity loss that cascades into later CPTs. A2R corrections happen too late to recover.

### 2. Mechanical/MHE Reliability (3 events, 11,742 units)

- **DCA1 (05/05)**: Torn collector belt on Flats Sorter → SEV2 → full stand-down at SOS
- **ORF4 (05/05)**: Ship Sorter SEV2 from amnesty caught in belt → 69-minute stand-down
- **ORF3 (05/04)**: Low chute availability (~75%) + elevated rejects → full OB stand-down

---

## Facility-Level Trends (Repeat Offenders)

| Facility | COE Count | Total Misses | Primary Issue |
|----------|-----------|-------------|---------------|
| ORF3 | 3 | 13,958 | Dock perf + MHE + Staffing |
| DCA1 | 3 | 13,907 | MHE + Pick rate + Dock |
| EWR9 | 3 | 12,534 | Staffing (consistent P1 under-HC) |
| SYR1 | 2 | 6,859 | Dock perf + SS recirc |
| LGA9 | 2 | 6,787 | Dock perf + Dwell |

---

## Recommendations

### Immediate Actions (This Week)

1. **Dock Staffing Compliance**: Mandate dock HC validation at SOS+30 with escalation path if >10% under plan. SYR1 and JFK8 both showed dock understaffing as a direct driver.

2. **EWR9 P1 Staffing Root Cause**: Three consecutive nights of -16 to -31 HC under plan in P1. Site leadership needs to address why planned HC is not being delivered at shift start. This is not a CF issue — it's a site execution gap.

3. **Recirc Threshold Alerting**: Establish automated escalation when SS/MRS recirc exceeds 20% for >15 minutes. Multiple sites saw recirc climb unchecked before intervention.

### Medium-Term Actions (2-4 Weeks)

4. **Dock Capacity Planning Review**: Sites with repeated dock performance COEs (ORF3, SYR1, JFK8) should conduct a dock capacity deep-dive including water spider ratios, directed palletize staffing models, and container build rates vs. plan.

5. **Preventive Maintenance on Ship Sorters**: DCA1 and ORF4 both experienced SEV2 events from debris/amnesty in belts. Review PM schedules and amnesty clearance protocols.

6. **Pick Floor Balance Automation**: DCA1 and EWR4 both showed significant pod gapping (7-12%) from stow/pick congestion. Evaluate whether floor assignment logic can better balance concurrent stow and pick operations.

### Long-Term Actions (1-2 Months)

7. **Cart Trailer Planning Integration**: LGA9's miss of 4,782 units was directly caused by ROC not planning enough cart trailers — a known week-over-week issue that was escalated but closed without resolution. Needs systemic fix.

8. **A2R Timing Standard**: Multiple sites show A2R happening after capacity is already lost. Evaluate whether A2R cadence should be accelerated in P1 when HC deviations exceed 10%.

---

## Summary

The data clearly shows that **Ship Dock throughput constraints driven by recirculation and understaffing** are the dominant failure mode across the network. While mechanical SEV2 events are high-impact, they are less frequent and harder to prevent. The dock performance pattern is both frequent and addressable through better staffing compliance, earlier intervention on recirc, and improved container management.

**EWR9's repeated P1 staffing failures** deserve specific site-level accountability — three consecutive nights of the same root cause with the same magnitude suggests a planning or execution gap that is not being addressed.

---

*Report generated: May 11, 2026*  
*Data source: ECFT Late Slam COE entries, May 3-5, 2026*  
*Prepared by: Central Flow Analysis*
