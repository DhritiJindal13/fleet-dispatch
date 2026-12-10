import fs from "node:fs";
import path from "node:path";

const API = "http://localhost:4000";
const ORDER_COUNT = 30;

const hubs = [
  { name: "Sector 17 Plaza", lat: 30.7398, lng: 76.7827 },
  { name: "PGI", lat: 30.7650, lng: 76.7760 },
  { name: "Elante Mall", lat: 30.7056, lng: 76.8013 },
  { name: "Sukhna Lake", lat: 30.7421, lng: 76.8188 },
  { name: "Sector 35", lat: 30.7240, lng: 76.7585 },
  { name: "Rock Garden", lat: 30.7525, lng: 76.8101 },
  { name: "Sector 22", lat: 30.7333, lng: 76.7720 },
  { name: "ISBT Sector 43", lat: 30.7189, lng: 76.7473 },
  { name: "Panjab University", lat: 30.7597, lng: 76.7684 },
  { name: "Rose Garden", lat: 30.7479, lng: 76.7819 },
];

type Recommendation = {
  id: number;
  name: string;
  pickup_distance_km: string | number;
  estimated_minutes: string | number;
};

type RecommendationResponse = {
  recommendations: Recommendation[];
  strategyUsed: string;
  aiPowered: boolean;
};

type Result = {
  orderId: number;
  aiDriver: number | null;
  nearestDriver: number | null;
  aiPickupKm: number | null;
  nearestPickupKm: number | null;
  aiEstimatedMinutes: number | null;
  nearestEstimatedMinutes: number | null;
  aiPowered: boolean;
  aiStrategyUsed: string;
};

async function request(url: string, options?: RequestInit): Promise<any> {
  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      `${response.status} ${response.statusText}: ${JSON.stringify(body)}`
    );
  }

  return body;
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return Number(
    (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2)
  );
}

async function getRecommendation(
  orderId: number,
  strategy: "ai" | "nearest"
): Promise<RecommendationResponse> {
  return request(
    `${API}/orders/${orderId}/recommendations?strategy=${strategy}`
  );
}

async function main() {
  console.log(`Creating ${ORDER_COUNT} benchmark orders...`);

  const results: Result[] = [];
  const deadline = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

  for (let i = 0; i < ORDER_COUNT; i++) {
    const pickupIndex = (i * 7 + 1) % hubs.length;
    let dropoffIndex = (i * 3 + 5) % hubs.length;

    if (dropoffIndex === pickupIndex) {
      dropoffIndex = (dropoffIndex + 1) % hubs.length;
    }

    const pickup = hubs[pickupIndex];
    const dropoff = hubs[dropoffIndex];

    const order = await request(`${API}/orders`, {
      method: "POST",
      body: JSON.stringify({
        pickupLabel: pickup.name,
        dropoffLabel: dropoff.name,
        pickup: { lat: pickup.lat, lng: pickup.lng },
        dropoff: { lat: dropoff.lat, lng: dropoff.lng },
        deadline,
      }),
    });

    console.log(
      `Order ${i + 1}/${ORDER_COUNT} created: #${order.id} (${pickup.name} → ${dropoff.name})`
    );

    // Query both strategies for the same order.
    const ai = await getRecommendation(order.id, "ai");
    const nearest = await getRecommendation(order.id, "nearest");

    const aiTop = ai.recommendations?.[0];
    const nearestTop = nearest.recommendations?.[0];

    results.push({
      orderId: order.id,
      aiDriver: aiTop ? Number(aiTop.id) : null,
      nearestDriver: nearestTop ? Number(nearestTop.id) : null,
      aiPickupKm: aiTop ? Number(aiTop.pickup_distance_km) : null,
      nearestPickupKm: nearestTop
        ? Number(nearestTop.pickup_distance_km)
        : null,
      aiEstimatedMinutes: aiTop
        ? Number(aiTop.estimated_minutes)
        : null,
      nearestEstimatedMinutes: nearestTop
        ? Number(nearestTop.estimated_minutes)
        : null,
      aiPowered: ai.aiPowered === true,
      aiStrategyUsed: ai.strategyUsed,
    });

    console.log(
      `  AI: ${aiTop?.name ?? "No driver"} (${ai.strategyUsed}) | Nearest: ${nearestTop?.name ?? "No driver"}`
    );
  }

  const aiDistances = results
    .map((r) => r.aiPickupKm)
    .filter((v): v is number => v !== null);

  const nearestDistances = results
    .map((r) => r.nearestPickupKm)
    .filter((v): v is number => v !== null);

  const aiMinutes = results
    .map((r) => r.aiEstimatedMinutes)
    .filter((v): v is number => v !== null);

  const nearestMinutes = results
    .map((r) => r.nearestEstimatedMinutes)
    .filter((v): v is number => v !== null);

  const report = {
    benchmark: "AI recommendations vs nearest-driver baseline",
    createdAt: new Date().toISOString(),
    ordersCompared: results.length,
    successfulAiRankings: results.filter((r) => r.aiPowered).length,
    aiFallbacks: results.filter((r) => !r.aiPowered).length,
    ai: {
      averageTopDriverPickupKm: average(aiDistances),
      averageTopDriverEstimatedMinutes: average(aiMinutes),
    },
    nearest: {
      averageTopDriverPickupKm: average(nearestDistances),
      averageTopDriverEstimatedMinutes: average(nearestMinutes),
    },
    differentTopDriverCount: results.filter(
      (r) => r.aiDriver !== r.nearestDriver
    ).length,
    results,
    limitations: [
      "This compares recommendation decisions, not completed deliveries.",
      "Orders were not assigned or delivered by this script.",
      "On-time delivery rate and actual distance driven were not measured.",
      "Driver GPS positions can change while the live simulator is running.",
      "AI fallback responses are counted separately from successful AI rankings.",
    ],
  };

  const output = path.resolve("benchmark-results.json");
  fs.writeFileSync(output, JSON.stringify(report, null, 2));

  console.log("\n===== BENCHMARK SUMMARY =====");
  console.log(JSON.stringify(report, null, 2));
  console.log(`\nSaved report to ${output}`);
}

main().catch((error) => {
  console.error("\nBenchmark failed:", error);
  process.exitCode = 1;
});
