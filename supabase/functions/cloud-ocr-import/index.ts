import { createClient } from "npm:@supabase/supabase-js@2";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
    },
  });
}

async function uploadToGeminiFiles(
  bytes: Uint8Array,
  mimeType: string,
  displayName: string,
  apiKey: string
): Promise<{ uri: string; name: string; mimeType: string }> {
  // Step 1: Start resumable upload session
  const startRes = await fetch(
    `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: {
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(bytes.byteLength),
        "X-Goog-Upload-Header-Content-Type": mimeType,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        file: { display_name: displayName.slice(0, 120) },
      }),
    }
  );

  if (!startRes.ok) {
    const errText = await startRes.text();
    throw new Error(
      `Gemini Files start upload gagal (${startRes.status}): ${errText.slice(0, 300)}`
    );
  }

  const uploadUrl = startRes.headers.get("x-goog-upload-url");
  if (!uploadUrl) {
    throw new Error("Gemini Files API tidak mengembalikan x-goog-upload-url.");
  }

  // Step 2: Upload bytes and finalize
  const uploadRes = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      "Content-Length": String(bytes.byteLength),
      "X-Goog-Upload-Offset": "0",
      "X-Goog-Upload-Command": "upload, finalize",
    },
    body: bytes,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(
      `Gemini Files finalize upload gagal (${uploadRes.status}): ${errText.slice(0, 300)}`
    );
  }

  const uploaded = await uploadRes.json();
  const fileObj = uploaded?.file;
  if (!fileObj?.uri || !fileObj?.name) {
    throw new Error("Respons Gemini Files API tidak memiliki file.uri.");
  }

  // Step 3: Poll until file is ACTIVE (important for large PDFs)
  let state = fileObj.state || "ACTIVE";
  let attempts = 0;
  while (state === "PROCESSING" && attempts < 18) {
    await new Promise((r) => setTimeout(r, 1500));
    attempts++;
    const statusRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${fileObj.name}?key=${encodeURIComponent(apiKey)}`
    );
    if (statusRes.ok) {
      const statusJson = await statusRes.json();
      state = statusJson?.state || "ACTIVE";
      if (state === "FAILED") {
        throw new Error("Pemrosesan file di Gemini Cloud gagal (state=FAILED).");
      }
    }
  }

  if (state !== "ACTIVE") {
    throw new Error(
      "File PDF masih diproses di cloud. Silakan coba klik Proses lagi dalam beberapa detik."
    );
  }

  return {
    uri: fileObj.uri,
    name: fileObj.name,
    mimeType: fileObj.mimeType || mimeType,
  };
}

function sanitizeQuestions(
  rawList: unknown[],
  defaults: { tahap: string; kategori: string; sub_kategori: string }
) {
  const validCats = new Set(["TWK", "TIU", "TKP", "SKB"]);
  const out = [];

  for (const raw of rawList) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const pertanyaan = String(item.pertanyaan || "").trim();
    const opsi_a = String(item.opsi_a || "").trim();
    const opsi_b = String(item.opsi_b || "").trim();
    const opsi_c = String(item.opsi_c || "").trim();
    const opsi_d = String(item.opsi_d || "").trim();
    const opsi_e = String(item.opsi_e || "").trim();

    if (pertanyaan.length < 10 || !opsi_a || !opsi_b || !opsi_c || !opsi_d || !opsi_e) {
      continue;
    }

    const rawCat = String(item.kategori || defaults.kategori || "TWK")
      .toUpperCase()
      .trim();
    const kategori = validCats.has(rawCat) ? rawCat : defaults.kategori;
    const tahap = kategori === "SKB" ? "SKB" : defaults.tahap || "SKD";
    const sub_kategori =
      String(item.sub_kategori || defaults.sub_kategori || "Umum").trim() || "Umum";
    const pembahasan =
      String(item.pembahasan || "").trim() ||
      "Diekstrak otomatis via Cloud OCR. Silakan verifikasi pembahasan saat kurasi.";

    let kunci = String(item.kunci_jawaban || "")
      .toUpperCase()
      .replace(/[^A-E]/g, "")
      .slice(0, 1);

    let bobot_tkp: Record<string, number> | null = null;
    if (kategori === "TKP") {
      const rawBobot = item.bobot_tkp as Record<string, unknown> | undefined;
      if (rawBobot && typeof rawBobot === "object") {
        const cleaned: Record<string, number> = {};
        let validCount = 0;
        for (const k of ["A", "B", "C", "D", "E"]) {
          const val = Number(rawBobot[k]);
          if (Number.isFinite(val) && val >= 1 && val <= 5) {
            cleaned[k] = Math.round(val);
            validCount++;
          }
        }
        if (validCount === 5) bobot_tkp = cleaned;
      }
      if (!bobot_tkp) {
        const best = kunci || "A";
        const letters = ["A", "B", "C", "D", "E"];
        const scores = [5, 4, 3, 2, 1];
        bobot_tkp = {};
        let idx = 1;
        for (const l of letters) {
          if (l === best) {
            bobot_tkp[l] = 5;
          } else {
            bobot_tkp[l] = scores[idx++] || 1;
          }
        }
      }
      kunci = "";
    } else {
      if (!["A", "B", "C", "D", "E"].includes(kunci)) {
        kunci = "A";
      }
    }

    out.push({
      tahap,
      kategori,
      sub_kategori,
      pertanyaan,
      opsi_a,
      opsi_b,
      opsi_c,
      opsi_d,
      opsi_e,
      kunci_jawaban: kategori === "TKP" ? null : kunci,
      bobot_tkp: kategori === "TKP" ? bobot_tkp : null,
      pembahasan,
    });
  }

  return out;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method tidak didukung. Gunakan POST." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const geminiApiKey = Deno.env.get("GEMINI_API_KEY");

    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
      return jsonResponse(
        { ok: false, error: "Konfigurasi environment Supabase Edge Function belum lengkap." },
        500
      );
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse(
        { ok: false, error: "Autentikasi diperlukan. Silakan login terlebih dahulu." },
        401
      );
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authErr,
    } = await userClient.auth.getUser();

    if (authErr || !user) {
      return jsonResponse(
        { ok: false, error: "Sesi login tidak valid atau kedaluwarsa. Silakan login ulang." },
        401
      );
    }

    if (!geminiApiKey) {
      return jsonResponse(
        {
          ok: false,
          code: "MISSING_GEMINI_API_KEY",
          error:
            "Secret GEMINI_API_KEY belum diset di Supabase Edge Function Secrets. Admin perlu menambahkan GEMINI_API_KEY agar Cloud OCR aktif.",
        },
        503
      );
    }

    const payload = await req.json();
    const storagePath = String(payload?.storage_path || "").trim();
    let fileUri = String(payload?.file_uri || "").trim();
    let mimeType = String(payload?.mime_type || "application/pdf").trim().toLowerCase();
    const fileName = String(payload?.file_name || "dokumen-cpns.pdf").trim();
    const tahap = String(payload?.tahap || "SKD").toUpperCase();
    const kategori = String(payload?.kategori || "TWK").toUpperCase();
    const subKategori = String(payload?.sub_kategori || "Umum").trim() || "Umum";

    const pageStart = Math.max(1, Math.min(2000, Number(payload?.page_start) || 1));
    const requestedEnd = Number(payload?.page_end) || pageStart + 24;
    const pageEnd = Math.max(pageStart, Math.min(pageStart + 29, requestedEnd));

    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return jsonResponse(
        {
          ok: false,
          error: `Tipe file tidak didukung (${mimeType}). Gunakan PDF, PNG, JPG, atau WEBP.`,
        },
        400
      );
    }

    // Upload to Gemini Cloud Files API if file_uri is not yet cached from previous batch
    if (!fileUri) {
      if (!storagePath) {
        return jsonResponse(
          { ok: false, error: "storage_path atau file_uri wajib disertakan." },
          400
        );
      }

      if (!storagePath.startsWith(`${user.id}/`) || storagePath.includes("..")) {
        return jsonResponse(
          { ok: false, error: "Akses ditolak: path file tidak sesuai pemilik sesi." },
          403
        );
      }

      const adminClient = createClient(supabaseUrl, supabaseServiceKey);
      try {
        const { data: blob, error: dlErr } = await adminClient.storage
          .from("ocr-temp-uploads")
          .download(storagePath);

        if (dlErr || !blob) {
          return jsonResponse(
            {
              ok: false,
              error: `Gagal mengunduh file dari cloud temp storage: ${dlErr?.message || "tidak ditemukan"}`,
            },
            404
          );
        }

        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (bytes.byteLength === 0) {
          return jsonResponse({ ok: false, error: "File kosong (0 byte)." }, 400);
        }

        const uploaded = await uploadToGeminiFiles(
          bytes,
          mimeType,
          fileName,
          geminiApiKey
        );
        fileUri = uploaded.uri;
        mimeType = uploaded.mimeType || mimeType;
      } finally {
        // Always clean up temporary file from Supabase Storage immediately (0 MB persistent footprint)
        await adminClient.storage
          .from("ocr-temp-uploads")
          .remove([storagePath])
          .catch(() => {});
      }
    }

    const isPdf = mimeType === "application/pdf";
    const scopeInstruction = isPdf
      ? `FOKUS HANYA PADA HALAMAN ${pageStart} SAMPAI HALAMAN ${pageEnd} dari dokumen PDF ini. Jika dokumen memiliki lebih sedikit halaman dari ${pageStart}, kembalikan array questions kosong dan sebutkan di notes.`
      : `Baca dan OCR seluruh teks pada gambar ini secara teliti.`;

    const prompt = `Anda adalah mesin Cloud OCR & ekstraktor soal CPNS profesional untuk aplikasi AmbisinASN.
${scopeInstruction}

Tugas Anda:
1. Lakukan OCR penuh (termasuk jika halaman berupa hasil scan/foto) dan ekstrak SEMUA soal pilihan ganda CPNS yang lengkap (memiliki teks pertanyaan dan 5 opsi A, B, C, D, E).
2. Hapus nomor urut soal di awal pertanyaan (misal "1.", "25.") dan hapus label huruf di awal teks opsi (misal "A.", "b)").
3. Pertahankan tanda baca, angka, pecahan, deret, atau simbol matematika dengan rapi.
4. Gunakan kategori default "${kategori}" (tahap "${tahap}", sub_kategori "${subKategori}"), kecuali isi soal jelas termasuk kategori lain (TWK / TIU / TKP / SKB).
5. Untuk TKP, isi "bobot_tkp" dengan skor 1-5 untuk A..E dan "kunci_jawaban": "". Untuk TWK/TIU/SKB, isi "kunci_jawaban" dengan satu huruf A/B/C/D/E (jika kunci ada di dokumen gunakan kunci dokumen; jika tidak ada tentukan jawaban paling tepat berdasarkan materi CPNS).
6. Isi "pembahasan" dengan pembahasan dari dokumen jika tersedia, atau penjelasan singkat yang akurat dan logis.
7. Jangan mengarang soal yang tidak ada di dokumen. Jangan memotong soal setengah jadi.

Kembalikan HANYA JSON valid dengan struktur persis berikut:
{
  "estimated_total_pages": <angka perkiraan total halaman dokumen, atau 1 jika gambar>,
  "notes": "<ringkasan singkat 1 kalimat: misal berhasil membaca 18 soal dari hal 1-25>",
  "questions": [
    {
      "tahap": "SKD",
      "kategori": "TWK",
      "sub_kategori": "Umum",
      "pertanyaan": "...",
      "opsi_a": "...",
      "opsi_b": "...",
      "opsi_c": "...",
      "opsi_d": "...",
      "opsi_e": "...",
      "kunci_jawaban": "A",
      "bobot_tkp": null,
      "pembahasan": "..."
    }
  ]
}`;

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiApiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  file_data: {
                    mime_type: mimeType,
                    file_uri: fileUri,
                  },
                },
                { text: prompt },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!geminiRes.ok) {
      const errBody = await geminiRes.text();
      return jsonResponse(
        {
          ok: false,
          error: `Cloud OCR Gemini gagal (${geminiRes.status}): ${errBody.slice(0, 320)}`,
        },
        502
      );
    }

    const geminiJson = await geminiRes.json();
    const rawText =
      geminiJson?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text || "")
        .join("\n")
        .trim() || "";

    if (!rawText) {
      return jsonResponse(
        {
          ok: false,
          error: "Cloud OCR tidak menghasilkan output teks. Pastikan halaman tidak kosong.",
        },
        422
      );
    }

    let parsed: Record<string, unknown>;
    try {
      const cleanedJson = rawText
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      parsed = JSON.parse(cleanedJson);
    } catch {
      return jsonResponse(
        {
          ok: false,
          error: "Respons Cloud OCR bukan JSON valid. Coba perkecil rentang halaman (misal 15 halaman per batch).",
        },
        502
      );
    }

    const rawQuestions = Array.isArray(parsed?.questions) ? parsed.questions : [];
    const items = sanitizeQuestions(rawQuestions, {
      tahap,
      kategori,
      sub_kategori: subKategori,
    });

    const estimatedTotalPages = Number(parsed?.estimated_total_pages) || (isPdf ? pageEnd : 1);
    const notes = String(parsed?.notes || "").trim();

    return jsonResponse({
      ok: true,
      provider: "gemini-2.5-flash-cloud",
      file_uri: fileUri,
      mime_type: mimeType,
      page_start: isPdf ? pageStart : 1,
      page_end: isPdf ? pageEnd : 1,
      estimated_total_pages: estimatedTotalPages,
      notes,
      count: items.length,
      items,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return jsonResponse({ ok: false, error: msg }, 500);
  }
});
