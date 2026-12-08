export interface SourceChunk {
	id: number;
	text: string;
	score: number;
}

export interface VectorChunk {
	id: number;
	text: string;
	embedding: number[];
}

/**
 * Splits extracted PDF text into chunks of up to `chunkSize` characters (default 500).
 */
export function splitTextIntoChunks(rawText: string, chunkSize = 500): string[] {
	const normalized = rawText
		.replace(/\r\n/g, "\n")
		.replace(/[ \t]+/g, " ")
		.replace(/\n{3,}/g, "\n\n")
		.trim();

	if (!normalized) return [];

	const chunks: string[] = [];
	for (let i = 0; i < normalized.length; i += chunkSize) {
		const chunk = normalized.slice(i, i + chunkSize).trim();
		if (chunk) {
			chunks.push(chunk);
		}
	}
	return chunks;
}

/**
 * Computes cosine similarity between two equal-length embedding vectors.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
	const len = Math.min(a.length, b.length);
	if (len === 0) return 0;

	let dot = 0;
	let normA = 0;
	let normB = 0;

	for (let i = 0; i < len; i++) {
		dot += a[i] * b[i];
		normA += a[i] * a[i];
		normB += b[i] * b[i];
	}

	const denom = Math.sqrt(normA) * Math.sqrt(normB);
	return denom === 0 ? 0 : dot / denom;
}
