/** Neutral, spoiler-free content pack used only by the tests. */
export function samplePack() {
  return {
    format: "darkstar-solar-line/content-pack",
    id: "sample",
    title: "Sample pack",
    version: 1,
    crisis: {
      metrics: [
        { id: "morale", name: "Morale", unit: "%", min: 0, max: 100, better: "high", initial: 70, description: "How the crew feels.",
          bands: [{ name: "Nominal", min: 75 }, { name: "Strained", min: 50 }, { name: "Critical", min: 25 }, { name: "Failing" }] },
        { id: "queue", name: "Queue", unit: "days", min: 0, max: 365, better: "low", initial: 5,
          bands: [{ name: "Nominal", max: 7 }, { name: "Strained", max: 20 }, { name: "Failing" }] }
      ],
      consequences: [
        { id: "low-morale", name: "Low Morale", system: "Social", metric: "morale", gm: "SAMPLE-GM-NOTE",
          levels: [
            { name: "In effect", when: { op: "<", value: 50 }, text: "SAMPLE-HIDDEN-TEXT −1 to checks." },
            { name: "Escalated", when: { op: "<", value: 25 }, text: "−2 to checks." }
          ] },
        { id: "slow", name: "Slow Repairs", system: "Ship", metric: "queue",
          levels: [{ name: "In effect", when: { op: ">", value: 20 }, text: "Half speed." }] }
      ]
    },
    freeman: {
      teaser: "You have heard this before somewhere...",
      keys: [{ id: "k1", name: "SAMPLE-KEY-NAME", location: "Somewhere", text: "SAMPLE-KEY-TEXT", gm: "SAMPLE-GM-NOTE" }],
      crumbs: [{ id: "b1", name: "SAMPLE-CRUMB-NAME", location: "Elsewhere", text: "SAMPLE-CRUMB-TEXT" }]
    }
  };
}
