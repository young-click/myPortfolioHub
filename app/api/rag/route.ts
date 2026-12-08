import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { PDFParse } from "pdf-parse";
import {
	cosineSimilarity,
	splitTextIntoChunks,
	VectorChunk,
} from "@/lib/rag";

const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB
const EMBEDDING_BATCH_SIZE = 100;
const EMBEDDING_MODELS = [
	"gemini-embedding-001",
	"gemini-embedding-2",
	"text-embedding-004",
] as const;

interface RagGlobalStore {
	fileName: string | null;
	pageCount: number;
	embeddingModel: string;
	chunks: VectorChunk[];
}

// Global in-memory vector store for the prototype (persists across HMR in dev)
const globalForRag = globalThis as unknown as {
	__esgRagStore?: RagGlobalStore;
};

function getRagStore(): RagGlobalStore {
	if (!globalForRag.__esgRagStore) {
		globalForRag.__esgRagStore = {
			fileName: null,
			pageCount: 0,
			embeddingModel: EMBEDDING_MODELS[0],
			chunks: [],
		};
	}
	return globalForRag.__esgRagStore;
}

function getGenAIClient(): GoogleGenerativeAI {
	const apiKey = process.env.GEMINI_API_KEY;
	if (!apiKey) {
		throw new Error("GEMINI_API_KEY is not configured on the server.");
	}
	return new GoogleGenerativeAI(apiKey);
}


async function createEmbeddingsForChunks(
	genAI: GoogleGenerativeAI,
	textChunks: string[],
): Promise<{ embeddings: number[][]; model: string }> {
	let lastError: unknown;

	for (const modelName of EMBEDDING_MODELS) {
		try {
			const embeddingModel = genAI.getGenerativeModel({ model: modelName });
			const allEmbeddings: number[][] = [];

			for (let i = 0; i < textChunks.length; i += EMBEDDING_BATCH_SIZE) {
				const batch = textChunks.slice(i, i + EMBEDDING_BATCH_SIZE);
				const batchResponse = await embeddingModel.batchEmbedContents({
					requests: batch.map((text) => ({
						content: { role: "user", parts: [{ text }] },
					})),
				});

				for (const item of batchResponse.embeddings) {
					allEmbeddings.push(item.values);
				}
			}

			return { embeddings: allEmbeddings, model: modelName };
		} catch (err) {
			lastError = err;
			console.warn(`Embedding model "${modelName}" failed, trying next:`, err);
		}
	}

	throw lastError instanceof Error
		? lastError
		: new Error("All embedding models failed.");
}

async function answerQuestionFromStore(
	genAI: GoogleGenerativeAI,
	question: string,
	store: RagGlobalStore,
) {
	if (store.chunks.length === 0) {
		return NextResponse.json(
			{ error: "No PDF has been uploaded yet. Please upload a PDF first." },
			{ status: 400 },
		);
	}

	const embeddingModel = genAI.getGenerativeModel({
		model: store.embeddingModel || EMBEDDING_MODELS[0],
	});
	const questionEmbedResult = await embeddingModel.embedContent(question);
	const questionEmbedding = questionEmbedResult.embedding.values;

	const rankedChunks = store.chunks
		.map((chunk) => ({
			id: chunk.id,
			text: chunk.text,
			score: Number(
				cosineSimilarity(questionEmbedding, chunk.embedding).toFixed(4),
			),
		}))
		.sort((a, b) => b.score - a.score)
		.slice(0, 3);

	const context = rankedChunks
		.map((chunk, idx) => `[Chunk ${idx + 1}]: ${chunk.text}`)
		.join("\n\n");

	const prompt = `Answer the user's question based ONLY on the following context. If the answer is not in the context, say 'I don't know based on the provided document.' Context: ${context}. Question: ${question}.`;

	const chatModel = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
	const result = await chatModel.generateContent(prompt);
	const answer = result.response.text().trim();

	return NextResponse.json({
		success: true,
		answer,
		sources: rankedChunks,
	});
}

export async function POST(req: NextRequest) {
	let parser: PDFParse | null = null;

	try {
		const genAI = getGenAIClient();
		const contentType = req.headers.get("content-type") || "";
		const store = getRagStore();

		if (contentType.includes("multipart/form-data")) {
			const formData = await req.formData();
			const file = formData.get("file") as File | null;
			const question = (formData.get("question") as string | null)?.trim();

			if (!file) {
				return NextResponse.json(
					{ error: "Please upload a PDF file." },
					{ status: 400 },
				);
			}

			const isPdf =
				file.type === "application/pdf" ||
				file.name.toLowerCase().endsWith(".pdf");
			if (!isPdf) {
				return NextResponse.json(
					{ error: "Unsupported file type. Please upload a PDF file." },
					{ status: 400 },
				);
			}

			if (file.size === 0) {
				return NextResponse.json(
					{ error: "The uploaded PDF file is empty." },
					{ status: 400 },
				);
			}

			if (file.size > MAX_FILE_SIZE_BYTES) {
				return NextResponse.json(
					{ error: "File exceeds the 20 MB maximum size limit." },
					{ status: 400 },
				);
			}

			const arrayBuffer = await file.arrayBuffer();
			const buffer = Buffer.from(arrayBuffer);

			parser = new PDFParse({ data: buffer });
			const textResult = await parser.getText();
			const rawText = textResult.text || "";

			const textChunks = splitTextIntoChunks(rawText, 500);
			if (textChunks.length === 0) {
				return NextResponse.json(
					{
						error:
							"No extractable text found in this PDF. Please upload a text-based PDF.",
					},
					{ status: 422 },
				);
			}

			const { embeddings, model } = await createEmbeddingsForChunks(
				genAI,
				textChunks,
			);

			store.fileName = file.name;
			store.pageCount = textResult.total || textResult.pages?.length || 1;
			store.embeddingModel = model;
			store.chunks = textChunks.map((text, index) => ({
				id: index + 1,
				text,
				embedding: embeddings[index] || [],
			}));

			// If a question was sent alongside the PDF, answer it immediately
			if (question) {
				return await answerQuestionFromStore(genAI, question, store);
			}

			return NextResponse.json({
				success: true,
				fileName: store.fileName,
				pageCount: store.pageCount,
				chunkCount: store.chunks.length,
			});
		}

		// Handle JSON question request
		const body = (await req.json()) as { question?: string };
		const question = body.question?.trim();

		if (!question) {
			return NextResponse.json(
				{ error: "Please enter a question." },
				{ status: 400 },
			);
		}

		return await answerQuestionFromStore(genAI, question, store);
	} catch (error: unknown) {
		console.error("RAG API error:", error);
		const message =
			error instanceof Error
				? error.message
				: "An unexpected error occurred in the RAG API.";
		return NextResponse.json({ error: message }, { status: 500 });
	} finally {
		if (parser) {
			await parser.destroy().catch(() => { });
		}
	}
}

export async function DELETE() {
	const store = getRagStore();
	store.fileName = null;
	store.pageCount = 0;
	store.embeddingModel = EMBEDDING_MODELS[0];
	store.chunks = [];
	return NextResponse.json({ success: true });
}
