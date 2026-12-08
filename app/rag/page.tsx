"use client";

import {
	ChangeEvent,
	DragEvent,
	FormEvent,
	useEffect,
	useRef,
	useState,
} from "react";
import Link from "next/link";
import {
	AlertCircle,
	ArrowLeft,
	BookOpen,
	Bot,
	CheckCircle2,
	FileText,
	Loader2,
	RotateCcw,
	Send,
	Sparkles,
	Upload,
	User,
} from "lucide-react";
import type { SourceChunk } from "@/lib/rag";

interface ChatMessage {
	id: string;
	role: "user" | "assistant";
	content: string;
	sources?: SourceChunk[];
	error?: boolean;
}

const SUGGESTED_QUESTIONS = [
	"What are the primary emissions reduction or net-zero targets?",
	"Summarize Scope 1, Scope 2, and Scope 3 greenhouse gas metrics.",
	"What social, workforce diversity, or governance commitments are reported?",
];

export default function EsgRagPage() {
	const fileInputRef = useRef<HTMLInputElement | null>(null);
	const chatEndRef = useRef<HTMLDivElement | null>(null);

	const [isDragging, setIsDragging] = useState(false);
	const [isUploading, setIsUploading] = useState(false);
	const [uploadError, setUploadError] = useState<string | null>(null);

	const [fileName, setFileName] = useState<string | null>(null);
	const [pageCount, setPageCount] = useState<number>(0);
	const [chunkCount, setChunkCount] = useState<number>(0);

	const [question, setQuestion] = useState("");
	const [isAsking, setIsAsking] = useState(false);
	const [messages, setMessages] = useState<ChatMessage[]>([]);

	useEffect(() => {
		chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
	}, [messages, isAsking]);

	const processFile = async (file: File) => {
		setUploadError(null);

		const isPdf =
			file.type === "application/pdf" ||
			file.name.toLowerCase().endsWith(".pdf");
		if (!isPdf) {
			setUploadError("Please upload a valid PDF file (.pdf).");
			return;
		}

		setIsUploading(true);
		try {
			const formData = new FormData();
			formData.append("file", file);

			const res = await fetch("/api/rag", {
				method: "POST",
				body: formData,
			});
			const data = await res.json();

			if (!res.ok) {
				throw new Error(data.error || "Failed to process PDF.");
			}

			setFileName(data.fileName);
			setPageCount(data.pageCount);
			setChunkCount(data.chunkCount || 0);
			setMessages([]);
		} catch (err: unknown) {
			const msg =
				err instanceof Error ? err.message : "Failed to upload and index PDF.";
			setUploadError(msg);
		} finally {
			setIsUploading(false);
			if (fileInputRef.current) {
				fileInputRef.current.value = "";
			}
		}
	};

	const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
		const selected = e.target.files?.[0];
		if (selected) {
			void processFile(selected);
		}
	};

	const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
		e.preventDefault();
		setIsDragging(false);
		const dropped = e.dataTransfer.files?.[0];
		if (dropped) {
			void processFile(dropped);
		}
	};

	const handleResetDocument = async () => {
		await fetch("/api/rag", { method: "DELETE" }).catch(() => { });
		setFileName(null);
		setPageCount(0);
		setChunkCount(0);
		setMessages([]);
		setUploadError(null);
		setQuestion("");
		if (fileInputRef.current) {
			fileInputRef.current.value = "";
		}
	};

	const submitQuestion = async (promptText: string) => {
		const trimmed = promptText.trim();
		if (!trimmed || isAsking || chunkCount === 0) return;

		const userMessage: ChatMessage = {
			id: `user-${Date.now()}`,
			role: "user",
			content: trimmed,
		};

		setMessages((prev) => [...prev, userMessage]);
		setQuestion("");
		setIsAsking(true);

		try {
			const res = await fetch("/api/rag", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ question: trimmed }),
			});

			const data = await res.json();

			if (!res.ok) {
				throw new Error(data.error || "Failed to generate an answer.");
			}

			const assistantMessage: ChatMessage = {
				id: `assistant-${Date.now()}`,
				role: "assistant",
				content: data.answer,
				sources: Array.isArray(data.sources) ? data.sources : [],
			};
			setMessages((prev) => [...prev, assistantMessage]);
		} catch (err: unknown) {
			const msg =
				err instanceof Error
					? err.message
					: "Something went wrong while answering your question.";
			setMessages((prev) => [
				...prev,
				{
					id: `error-${Date.now()}`,
					role: "assistant",
					content: msg,
					error: true,
				},
			]);
		} finally {
			setIsAsking(false);
		}
	};

	const handleSubmit = (e: FormEvent) => {
		e.preventDefault();
		void submitQuestion(question);
	};

	return (
		<div className="min-h-screen bg-slate-950 text-slate-100 relative overflow-hidden font-sans flex flex-col">
			{/* Ambient Background Glows */}
			<div className="absolute top-[-12%] left-[-10%] w-[520px] h-[520px] rounded-full bg-emerald-500/10 blur-[130px] pointer-events-none" />
			<div className="absolute bottom-[-12%] right-[-10%] w-[520px] h-[520px] rounded-full bg-cyan-500/10 blur-[130px] pointer-events-none" />

			{/* Top Navigation Bar */}
			<header className="border-b border-slate-900 bg-slate-950/80 backdrop-blur-md sticky top-0 z-40 px-6 py-4">
				<div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
					<Link
						href="/"
						className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold px-3.5 py-2 rounded-xl border border-slate-800 bg-slate-900/70 text-slate-200 hover:border-cyan-500/50 hover:text-cyan-400 transition-all duration-200"
					>
						<ArrowLeft className="w-4 h-4" />
						<span>Back to Portfolio</span>
					</Link>

					<div className="flex items-center gap-2 text-xs font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 rounded-full">
						<Sparkles className="w-3.5 h-3.5" />
						<span>RAG Prototype</span>
					</div>
				</div>
			</header>

			{/* Main Content */}
			<main className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 relative z-10 flex-1 flex flex-col gap-6">
				{/* Title Header */}
				<div className="text-center space-y-2">
					<h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
						ESG Document Q&amp;A (RAG Prototype)
					</h1>
					<p className="text-sm sm:text-base text-slate-400 max-w-2xl mx-auto">
						Upload a sustainability or ESG PDF report, ask questions, and inspect
						the exact vector-matched chunks backing every AI answer.
					</p>
				</div>

				{/* Section 1: PDF Upload */}
				<section className="bg-slate-900/60 border border-slate-800 backdrop-blur-xl rounded-2xl p-5 sm:p-6 shadow-xl">
					<div className="flex items-center justify-between gap-4 mb-4">
						<div className="flex items-center gap-2.5">
							<div className="h-9 w-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center">
								<FileText className="w-4 h-4" />
							</div>
							<div>
								<h2 className="text-sm font-semibold text-white">
									1. Upload ESG PDF Document
								</h2>
								<p className="text-xs text-slate-400">
									Text is extracted, split into 500-character chunks, and
									embedded with Gemini embeddings.
								</p>
							</div>
						</div>

						{fileName && !isUploading && (
							<button
								type="button"
								onClick={() => void handleResetDocument()}
								className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-red-400 px-3 py-1.5 rounded-lg border border-slate-800 hover:border-red-500/40 bg-slate-950/60 transition-colors cursor-pointer"
							>
								<RotateCcw className="w-3.5 h-3.5" />
								<span>Clear PDF</span>
							</button>
						)}
					</div>

					<label
						htmlFor="pdf-upload"
						onDragOver={(e) => {
							e.preventDefault();
							setIsDragging(true);
						}}
						onDragLeave={() => setIsDragging(false)}
						onDrop={handleDrop}
						className={`flex flex-col sm:flex-row items-center justify-between gap-4 rounded-xl border border-dashed p-5 transition-all cursor-pointer ${isDragging
								? "border-emerald-400 bg-emerald-500/10"
								: "border-slate-700 bg-slate-950/50 hover:border-cyan-500/50 hover:bg-slate-950/80"
							}`}
					>
						<div className="flex items-center gap-4 text-center sm:text-left">
							<div className="h-11 w-11 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-cyan-400 shrink-0">
								{isUploading ? (
									<Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
								) : (
									<Upload className="w-5 h-5" />
								)}
							</div>
							<div>
								<p className="text-sm font-medium text-slate-200">
									{isUploading
										? "Extracting text and generating embeddings..."
										: fileName
											? "Replace uploaded PDF"
											: "Click to choose a PDF or drag & drop here"}
								</p>
								<p className="text-xs text-slate-500 mt-0.5">
									Supports text-based PDF reports up to 20 MB
								</p>
							</div>
						</div>

						<span className="text-xs font-semibold px-4 py-2 rounded-lg bg-slate-800 text-slate-200 border border-slate-700 shrink-0">
							Select PDF
						</span>

						<input
							ref={fileInputRef}
							id="pdf-upload"
							type="file"
							accept=".pdf,application/pdf"
							onChange={handleFileChange}
							disabled={isUploading}
							className="sr-only"
						/>
					</label>

					{uploadError && (
						<div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
							<AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
							<span>{uploadError}</span>
						</div>
					)}

					{fileName && chunkCount > 0 && !isUploading && (
						<div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3">
							<div className="flex items-center gap-2.5 min-w-0">
								<CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
								<span className="text-xs sm:text-sm font-medium text-emerald-200 truncate">
									{fileName}
								</span>
							</div>
							<div className="flex items-center gap-2 text-xs text-emerald-300/90 font-mono">
								<span className="px-2 py-0.5 rounded-md bg-slate-950/60 border border-emerald-500/20">
									{pageCount} {pageCount === 1 ? "page" : "pages"}
								</span>
								<span className="px-2 py-0.5 rounded-md bg-slate-950/60 border border-emerald-500/20">
									{chunkCount} chunks embedded
								</span>
							</div>
						</div>
					)}
				</section>

				{/* Section 2: Chat Interface */}
				<section className="bg-slate-900/60 border border-slate-800 backdrop-blur-xl rounded-2xl p-5 sm:p-6 shadow-xl flex flex-col flex-1 min-h-[440px]">
					<div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
						<div className="flex items-center gap-2.5">
							<div className="h-9 w-9 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 flex items-center justify-center">
								<Bot className="w-4 h-4" />
							</div>
							<div>
								<h2 className="text-sm font-semibold text-white">
									2. Ask Questions About Your Document
								</h2>
								<p className="text-xs text-slate-400">
									Top 3 cosine-similar chunks are sent to Gemini with source
									excerpts displayed below.
								</p>
							</div>
						</div>
					</div>

					{/* Message History Area */}
					<div className="flex-1 overflow-y-auto py-5 space-y-6 max-h-[540px] pr-1">
						{messages.length === 0 && !isAsking && (
							<div className="h-full flex flex-col items-center justify-center text-center py-8 px-4">
								<div className="h-12 w-12 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-center text-slate-400 mb-3">
									<Bot className="w-6 h-6 text-cyan-400" />
								</div>
								<p className="text-sm font-medium text-slate-200 mb-1">
									{chunkCount > 0
										? `Ready to analyze "${fileName}"`
										: "Upload an ESG PDF above to start asking questions"}
								</p>
								<p className="text-xs text-slate-500 max-w-md mb-5">
									{chunkCount > 0
										? "Type your own question below or click one of these sample ESG prompts:"
										: "Once embedded, you can query emissions targets, governance policies, supply-chain metrics, and more."}
								</p>

								{chunkCount > 0 && (
									<div className="flex flex-wrap justify-center gap-2 max-w-2xl">
										{SUGGESTED_QUESTIONS.map((sample) => (
											<button
												key={sample}
												type="button"
												onClick={() => void submitQuestion(sample)}
												className="text-xs text-left px-3.5 py-2 rounded-xl border border-slate-800 bg-slate-950/70 text-slate-300 hover:border-cyan-500/50 hover:text-cyan-300 transition-colors cursor-pointer"
											>
												{sample}
											</button>
										))}
									</div>
								)}
							</div>
						)}

						{messages.map((msg) => (
							<div key={msg.id} className="space-y-3">
								{msg.role === "user" ? (
									<div className="flex items-start justify-end gap-3">
										<div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-cyan-500/15 border border-cyan-500/30 px-4 py-3 text-sm text-slate-100">
											{msg.content}
										</div>
										<div className="h-8 w-8 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300 shrink-0">
											<User className="w-4 h-4" />
										</div>
									</div>
								) : (
									<div className="flex items-start gap-3">
										<div
											className={`h-8 w-8 rounded-xl border flex items-center justify-center shrink-0 ${msg.error
													? "bg-red-500/10 border-red-500/30 text-red-400"
													: "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
												}`}
										>
											{msg.error ? (
												<AlertCircle className="w-4 h-4" />
											) : (
												<Bot className="w-4 h-4" />
											)}
										</div>

										<div className="flex-1 min-w-0 space-y-4">
											{/* AI Answer Box */}
											<div
												className={`rounded-2xl rounded-tl-sm border px-4 py-3.5 text-sm leading-relaxed whitespace-pre-wrap ${msg.error
														? "bg-red-500/10 border-red-500/30 text-red-200"
														: "bg-slate-950/75 border-slate-800 text-slate-200"
													}`}
											>
												{msg.content}
											</div>

											{/* Sources Section */}
											{msg.sources && msg.sources.length > 0 && (
												<div className="rounded-xl border border-slate-800/90 bg-slate-950/50 p-4 space-y-3">
													<div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-400">
														<BookOpen className="w-3.5 h-3.5" />
														<span>Sources ({msg.sources.length} PDF Chunks)</span>
													</div>

													<div className="grid gap-2.5 md:grid-cols-3">
														{msg.sources.map((source, idx) => (
															<div
																key={`${msg.id}-src-${source.id}`}
																className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2"
															>
																<div className="flex items-center justify-between gap-2 text-[11px]">
																	<span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
																		<FileText className="w-3 h-3" />
																		Source {idx + 1} · Chunk #{source.id}
																	</span>
																	<span className="font-mono text-slate-400">
																		{(source.score * 100).toFixed(1)}% sim
																	</span>
																</div>
																<p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">
																	{source.text}
																</p>
															</div>
														))}
													</div>
												</div>
											)}
										</div>
									</div>
								)}
							</div>
						))}

						{/* Loading State while generating answer */}
						{isAsking && (
							<div className="flex items-start gap-3">
								<div className="h-8 w-8 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
									<Bot className="w-4 h-4" />
								</div>
								<div className="rounded-2xl rounded-tl-sm border border-slate-800 bg-slate-950/75 px-4 py-3 text-sm text-slate-300 flex items-center gap-2.5">
									<Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
									<span>
										Embedding question, finding top chunks, and generating
										answer...
									</span>
								</div>
							</div>
						)}

						<div ref={chatEndRef} />
					</div>

					{/* Question Input Form */}
					<form
						onSubmit={handleSubmit}
						className="pt-4 border-t border-slate-800/80 flex flex-col sm:flex-row gap-3"
					>
						<input
							type="text"
							value={question}
							onChange={(e) => setQuestion(e.target.value)}
							placeholder={
								chunkCount > 0
									? "Ask a question about the uploaded ESG PDF..."
									: "Upload a PDF document first to enable Q&A..."
							}
							disabled={chunkCount === 0 || isAsking || isUploading}
							className="flex-1 rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/60 focus:ring-1 focus:ring-cyan-500/30 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
						/>
						<button
							type="submit"
							disabled={
								!question.trim() ||
								chunkCount === 0 ||
								isAsking ||
								isUploading
							}
							className="inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 hover:from-emerald-400 hover:to-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer shrink-0"
						>
							{isAsking ? (
								<>
									<Loader2 className="w-4 h-4 animate-spin" />
									<span>Thinking...</span>
								</>
							) : (
								<>
									<Send className="w-4 h-4" />
									<span>Ask AI</span>
								</>
							)}
						</button>
					</form>
				</section>
			</main>
		</div>
	);
}
