use std::collections::{BTreeMap, HashSet};

use greenroom_lib::config_files::{
    bundled_configs, validate_topic_id, BUNDLED_MARKING_SCHEME, TOPIC_CATEGORIES,
};
use greenroom_lib::topics::TECHNIQUE_IDS;

fn strip_md_bold(text: &str) -> String {
    text.replace("**", "")
}

#[test]
fn checklists_counts_ids_pillars_and_anchors_match_spec_and_marking_scheme() {
    let configs = bundled_configs().unwrap();
    let cl = &configs.checklists;

    assert_eq!(cl.scheme_version, 1);
    assert_eq!(cl.passes.len(), 3);
    assert_eq!(cl.passes[0].pass, "audio");
    assert_eq!(cl.passes[1].pass, "video");
    assert_eq!(cl.passes[2].pass, "both");

    assert_eq!(cl.passes[0].items.len(), 17);
    assert_eq!(cl.passes[1].items.len(), 14);
    assert_eq!(cl.passes[2].items.len(), 11);

    let audio_ids: Vec<&str> = cl.passes[0].items.iter().map(|i| i.id.as_str()).collect();
    let expected_audio: Vec<String> = (1..=17).map(|n| format!("A{n}")).collect();
    assert_eq!(
        audio_ids,
        expected_audio.iter().map(String::as_str).collect::<Vec<_>>()
    );

    let video_ids: Vec<&str> = cl.passes[1].items.iter().map(|i| i.id.as_str()).collect();
    let expected_video: Vec<String> = (1..=14).map(|n| format!("B{n}")).collect();
    assert_eq!(
        video_ids,
        expected_video.iter().map(String::as_str).collect::<Vec<_>>()
    );

    let both_ids: Vec<&str> = cl.passes[2].items.iter().map(|i| i.id.as_str()).collect();
    let expected_both: Vec<String> = (1..=11).map(|n| format!("C{n}")).collect();
    assert_eq!(
        both_ids,
        expected_both.iter().map(String::as_str).collect::<Vec<_>>()
    );

    let mut pillar_counts: BTreeMap<&str, usize> = BTreeMap::new();
    for pass in &cl.passes {
        for item in &pass.items {
            assert!(!item.check.trim().is_empty());
            assert!(!item.anchor_0.trim().is_empty());
            assert!(!item.anchor_2.trim().is_empty());
            *pillar_counts.entry(item.pillar.as_str()).or_insert(0) += 1;
        }
    }
    assert_eq!(pillar_counts.get("queen"), Some(&16));
    assert_eq!(pillar_counts.get("prince"), Some(&16));
    assert_eq!(pillar_counts.get("princess"), Some(&10));

    let rf_a: Vec<&str> = cl.passes[0].red_flags.iter().map(|r| r.id.as_str()).collect();
    assert_eq!(rf_a, vec!["RF-A1", "RF-A2", "RF-A3", "RF-A4", "RF-A5", "RF-A6", "RF-A7"]);
    let rf_b: Vec<&str> = cl.passes[1].red_flags.iter().map(|r| r.id.as_str()).collect();
    assert_eq!(rf_b, vec!["RF-B1", "RF-B2", "RF-B3", "RF-B4", "RF-B5", "RF-B6", "RF-B7"]);
    let rf_c: Vec<&str> = cl.passes[2].red_flags.iter().map(|r| r.id.as_str()).collect();
    assert_eq!(rf_c, vec!["RF-C1", "RF-C2", "RF-C3", "RF-C4", "RF-C5", "RF-C6"]);

    for pass in &cl.passes {
        for flag in &pass.red_flags {
            match flag.id.as_str() {
                "RF-C4" => assert_eq!(flag.auto.as_deref(), Some("speaking_under")),
                "RF-C5" => assert_eq!(flag.auto.as_deref(), Some("speaking_over")),
                _ => assert_eq!(flag.auto, None),
            }
        }
    }

    assert_eq!(cl.passes[0].notes, vec!["queen", "princess"]);
    assert_eq!(cl.passes[1].notes, vec!["prince", "princess"]);
    assert_eq!(cl.passes[2].notes, vec!["queen", "prince", "princess", "general"]);

    let md_clean = strip_md_bold(BUNDLED_MARKING_SCHEME);
    for pass in &cl.passes {
        assert!(
            md_clean.contains(&pass.instruction),
            "Instruction mismatch for {}: {}",
            pass.pass,
            pass.instruction
        );
        for item in &pass.items {
            let pillar_title = match item.pillar.as_str() {
                "queen" => "Queen",
                "prince" => "Prince",
                "princess" => "Princess",
                other => panic!("Unexpected pillar {other}"),
            };
            let expected_row = format!(
                "| {} | {} | {} | {} | {} | {} |",
                item.id, pillar_title, item.label, item.check, item.anchor_0, item.anchor_2
            );
            assert!(
                md_clean.contains(&expected_row),
                "Item {} drifted from MARKING_SCHEME.md:\nexpected row: {expected_row}",
                item.id
            );
        }
        for flag in &pass.red_flags {
            let expected_line = format!("- [ ] {} {}", flag.id, flag.label);
            assert!(
                md_clean.contains(&expected_line),
                "Red flag {} drifted from MARKING_SCHEME.md:\nexpected line: {expected_line}",
                flag.id
            );
        }
    }
}

#[test]
fn techniques_config_matches_marking_scheme_verbatim() {
    let configs = bundled_configs().unwrap();
    let tech = &configs.techniques;
    let md_clean = strip_md_bold(BUNDLED_MARKING_SCHEME);

    assert_eq!(tech.techniques.len(), 7);
    let ids: Vec<&str> = tech.techniques.iter().map(|t| t.id.as_str()).collect();
    assert_eq!(ids, TECHNIQUE_IDS);

    for t in &tech.techniques {
        let row = format!(
            "| {} | {} | {} | {} | {} |",
            t.id, t.stands_for, t.best_for, t.done_right, t.misuse
        );
        assert!(
            md_clean.contains(&row),
            "Technique {} drifted from MARKING_SCHEME.md:\n{row}",
            t.id
        );
    }

    assert_eq!(tech.categories.len(), 10);
    let cats: Vec<&str> = tech.categories.iter().map(|c| c.category.as_str()).collect();
    assert_eq!(cats, TOPIC_CATEGORIES);

    for row in &tech.categories {
        let md_row = format!(
            "| {} | {} | {} | {} | {} | {} |",
            row.category, row.opening, row.body_primary, row.body_secondary, row.points, row.note
        );
        assert!(
            md_clean.contains(&md_row),
            "Category technique row {} drifted from MARKING_SCHEME.md:\n{md_row}",
            row.category
        );
    }

    assert!(md_clean.contains(&tech.layering_rule));
}

#[test]
fn scoring_config_has_no_gaps_or_overlaps_and_matches_marking_scheme() {
    let configs = bundled_configs().unwrap();
    let sc = &configs.scoring;
    let md = BUNDLED_MARKING_SCHEME;

    for wpm in 0..=400 {
        let matches: Vec<i32> = sc
            .pace_bands
            .iter()
            .filter(|b| b.ranges.iter().any(|r| wpm >= r[0] && wpm <= r[1]))
            .map(|b| b.score)
            .collect();
        assert!(
            matches.len() <= 1,
            "Overlapping pace bands at WPM {wpm}: {matches:?}"
        );
        if (100..=200).contains(&wpm) {
            assert_eq!(matches.len(), 1, "Gap in pace bands at WPM {wpm}");
        } else {
            assert!(matches.is_empty(), "Unexpected pace band at WPM {wpm}");
        }
    }

    for secs in 0..=600_i64 {
        let matches: Vec<i32> = sc
            .timekeeper
            .duration
            .iter()
            .filter(|b| b.ranges.iter().any(|r| secs >= r[0] && secs <= r[1]))
            .map(|b| b.points)
            .collect();
        assert!(
            matches.len() <= 1,
            "Overlapping Timekeeper bands at {secs}s: {matches:?}"
        );
        if (210..=375).contains(&secs) {
            assert_eq!(matches.len(), 1, "Gap in Timekeeper bands at {secs}s");
        } else {
            assert!(matches.is_empty(), "Unexpected Timekeeper band at {secs}s");
        }
    }

    assert!(md.contains("| 4 | 130–160 |"));
    assert!(md.contains("| 3 | 120–129 or 161–175 |"));
    assert!(md.contains("| 2 | 110–119 or 176–190 |"));
    assert!(md.contains("| 1 | 100–109 or 191–200 |"));
    assert!(md.contains("| 4 | ≤ 1.0 | ≤ 2.0 | ≤ 0.5 |"));
    assert!(md.contains("| 3 | ≤ 2.0 | ≤ 4.0 | ≤ 1.0 |"));
    assert!(md.contains("| 2 | ≤ 4.0 | ≤ 6.0 | ≤ 2.0 |"));
    assert!(md.contains("| 1 | ≤ 6.0 | ≤ 9.0 | ≤ 3.0 |"));
    assert!(md.contains("| 4 | 0–1 |"));
    assert!(md.contains("| 3 | 2 |"));
    assert!(md.contains("| 2 | 3–4 |"));
    assert!(md.contains("| 1 | 5–6 |"));
}

#[test]
fn topics_config_has_150_unique_ids_in_the_10_categories() {
    let configs = bundled_configs().unwrap();
    assert_eq!(configs.topics.len(), 150);
    let known: HashSet<&str> = TOPIC_CATEGORIES.iter().copied().collect();
    let mut ids = HashSet::new();
    for topic in &configs.topics {
        assert!(validate_topic_id(&topic.id), "Bad topic id {}", topic.id);
        assert!(ids.insert(topic.id.clone()), "Duplicate id {}", topic.id);
        assert!(known.contains(topic.category.as_str()));
        assert!(!topic.text.trim().is_empty());
    }
}
