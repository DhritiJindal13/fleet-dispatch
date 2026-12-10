
import Groq from "groq-sdk";

export type DriverCandidate = {
  id: number;
  name: string;
  pickup_distance_km: number | string;
  estimated_minutes: number | string;
  minutes_remaining: number | string;
  feasible?: boolean;
  reason?: string;
};

export type RecommendationResult = {
  recommendations: DriverCandidate[];
  strategyRequested: "ai" | "nearest";
  strategyUsed: "ai" | "nearest" | "fallback";
  aiPowered: boolean;
  aiProvider: string | null;
};

function nearestFirst(candidates: DriverCandidate[]) {
  return [...candidates].sort(
    (a, b) =>
      Number(a.pickup_distance_km) -
      Number(b.pickup_distance_km)
  );
}

function fallbackFirst(candidates: DriverCandidate[]) {
  return [...candidates].sort((a, b) => {
    const feasibleDifference =
      Number(b.feasible) - Number(a.feasible);

    if (feasibleDifference !== 0) return feasibleDifference;

    const timeDifference =
      Number(a.estimated_minutes) -
      Number(b.estimated_minutes);

    if (timeDifference !== 0) return timeDifference;

    return (
      Number(a.pickup_distance_km) -
      Number(b.pickup_distance_km)
    );
  });
}

export async function rankDrivers(
  candidates: DriverCandidate[],
  strategy: "ai" | "nearest"
): Promise<RecommendationResult> {
  if (strategy === "nearest") {
    return {
      recommendations: nearestFirst(candidates),
      strategyRequested: strategy,
      strategyUsed: "nearest",
      aiPowered: false,
      aiProvider: null,
    };
  }

  if (!process.env.GROQ_API_KEY || candidates.length === 0) {
    return {
      recommendations: fallbackFirst(candidates),
      strategyRequested: strategy,
      strategyUsed: "fallback",
      aiPowered: false,
      aiProvider: null,
    };
  }

  try {
    const groq = new Groq({
      apiKey: process.env.GROQ_API_KEY,
    });

    const candidateData = candidates.map((driver) => ({
      id: Number(driver.id),
      name: driver.name,
      pickup_distance_km: Number(driver.pickup_distance_km),
      estimated_minutes: Number(driver.estimated_minutes),
      minutes_remaining: Number(driver.minutes_remaining),
      feasible: Boolean(driver.feasible),
    }));

    console.log("Candidates sent to Groq:", candidateData.length);

    const completion = await groq.chat.completions.create({
      model: "openai/gpt-oss-20b",
      temperature: 0.1,
      max_completion_tokens: 4000,
      include_reasoning: false,
      messages: [
        {
          role: "system",
          content: `
You are a fleet dispatch ranking engine.

Rank every supplied driver from best to worst.

Rules:
- Return every supplied driver ID exactly once.
- Never return an empty list when candidates are supplied.
- Rank feasible drivers above infeasible drivers.
- If all are infeasible, prefer the smallest deadline shortfall.
- Then prefer lower estimated completion time.
- Use pickup distance as a tie-breaker.
- Do not invent IDs or facts.

Return only JSON:
{
  "ranked_driver_ids": [1, 2, 3],
  "reasons": [
    {"id": 1, "reason": "Short reason"}
  ]
}
          `,
        },
        {
          role: "user",
          content: JSON.stringify({
            candidates: candidateData,
          }),
        },
      ],
    });

    console.log(
      "GROQ DEBUG:",
      JSON.stringify(completion.choices[0], null, 2)
    );

    console.log(
      "GROQ USAGE:",
      JSON.stringify(completion.usage, null, 2)
    );

    const content = completion.choices[0]?.message?.content;

    if (!content) {
      throw new Error("Empty Groq response content");
    }

    const parsed = JSON.parse(content);

    if (!Array.isArray(parsed.ranked_driver_ids)) {
      throw new Error("Invalid Groq ranking format");
    }

    const byId = new Map(
      candidates.map((driver) => [Number(driver.id), driver])
    );

    const seen = new Set<number>();
    const ranked: DriverCandidate[] = [];

    for (const rawId of parsed.ranked_driver_ids) {
      const id = Number(rawId);

      if (
        Number.isInteger(id) &&
        byId.has(id) &&
        !seen.has(id)
      ) {
        seen.add(id);
        ranked.push(byId.get(id)!);
      }
    }

    if (ranked.length === 0) {
      throw new Error("Groq returned no valid driver IDs");
    }

    for (const driver of candidates) {
      if (!seen.has(Number(driver.id))) {
        ranked.push(driver);
      }
    }

    const reasons = new Map<number, string>();

    if (Array.isArray(parsed.reasons)) {
      for (const item of parsed.reasons) {
        const id = Number(item.id);

        if (
          byId.has(id) &&
          typeof item.reason === "string" &&
          item.reason.trim()
        ) {
          reasons.set(id, item.reason.trim());
        }
      }
    }

    const recommendations = ranked.map((driver) => ({
      ...driver,
      reason:
        reasons.get(Number(driver.id)) ??
        "Ranked using feasibility, estimated completion time and pickup distance.",
    }));

    return {
      recommendations,
      strategyRequested: strategy,
      strategyUsed: "ai",
      aiPowered: true,
      aiProvider: "Groq",
    };
  } catch (error) {
    console.error("AI driver ranking failed:", error);

    return {
      recommendations: fallbackFirst(candidates),
      strategyRequested: strategy,
      strategyUsed: "fallback",
      aiPowered: false,
      aiProvider: null,
    };
  }
}
