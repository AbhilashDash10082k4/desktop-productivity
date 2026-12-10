//! Deterministic daily time-block allocator.
//! Type/function map: Allocation is one task's start/end minute interval;
//! allocate_time_blocks reserves locked intervals, places the supplied ordered
//! task durations inside the work window and daily target, and inserts configured
//! breaks between generated blocks. Helpers check free intervals and durations.
//! Connected files: called by commands/mod.rs during daily-plan generation;
//! behavior is documented in docs/planner-behavior.md and unit-tested here.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Allocation {
    pub task_id: String,
    pub start_minute: i64,
    pub end_minute: i64,
}

/// Places an already priority-sorted list of tasks into a working-day window.
/// Locked intervals are reserved first; planned task durations count toward the
/// daily target, and a configurable buffer is inserted between generated tasks.
pub fn allocate_time_blocks(
    tasks: &[(String, i64)],
    locked_intervals: &[(i64, i64)],
    day_start_minute: i64,
    day_end_minute: i64,
    daily_target_minutes: i64,
    break_minutes: i64,
) -> Vec<Allocation> {
    if day_end_minute <= day_start_minute || daily_target_minutes <= 0 {
        return Vec::new();
    }

    let mut occupied = locked_intervals
        .iter()
        .filter_map(|(start, end)| {
            let clipped_start = (*start).max(day_start_minute);
            let clipped_end = (*end).min(day_end_minute);
            (clipped_end > clipped_start).then_some((clipped_start, clipped_end))
        })
        .collect::<Vec<_>>();
    occupied.sort_by_key(|interval| interval.0);

    let mut allocated_minutes = occupied.iter().map(|(start, end)| *end - *start).sum::<i64>();
    let mut cursor = day_start_minute;
    let mut allocations = Vec::new();

    for (task_id, duration) in tasks {
        if *duration <= 0 || allocated_minutes + *duration > daily_target_minutes {
            continue;
        }

        loop {
            let collision = occupied
                .iter()
                .find(|(busy_start, busy_end)| *busy_start < cursor + *duration && *busy_end > cursor);
            match collision {
                Some((_, busy_end)) => cursor = *busy_end,
                None => break,
            }
        }

        if cursor + *duration > day_end_minute {
            continue;
        }

        let allocation = Allocation {
            task_id: task_id.clone(),
            start_minute: cursor,
            end_minute: cursor + *duration,
        };
        occupied.push((allocation.start_minute, allocation.end_minute));
        occupied.sort_by_key(|interval| interval.0);
        allocated_minutes += *duration;
        cursor = allocation.end_minute + break_minutes.max(0);
        allocations.push(allocation);
    }

    allocations
}

#[cfg(test)]
mod tests {
    use super::{allocate_time_blocks, Allocation};

    #[test]
    fn preserves_locked_intervals_and_adds_breaks() {
        let tasks = vec![("a".to_string(), 60), ("b".to_string(), 30)];
        let allocations = allocate_time_blocks(&tasks, &[(10 * 60, 11 * 60)], 9 * 60, 13 * 60, 180, 10);
        assert_eq!(allocations, vec![
            Allocation { task_id: "a".to_string(), start_minute: 9 * 60, end_minute: 10 * 60 },
            Allocation { task_id: "b".to_string(), start_minute: 11 * 60, end_minute: 11 * 60 + 30 },
        ]);
    }

    #[test]
    fn never_allocates_past_day_end_or_daily_target() {
        let tasks = vec![("a".to_string(), 90), ("b".to_string(), 60), ("c".to_string(), 20)];
        let allocations = allocate_time_blocks(&tasks, &[], 9 * 60, 11 * 60, 100, 5);
        assert_eq!(allocations.len(), 1);
        assert_eq!(allocations[0].end_minute, 10 * 60 + 30);
    }
}
