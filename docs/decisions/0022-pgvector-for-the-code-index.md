# 0022: The code index goes into Postgres (pgvector), not Qdrant

**Status:** accepted (2026-12-29)

**Decision:** The stored index of a repository's code (embeddings and keywords) lives in our Postgres, with pgvector. All search code stays behind one small module, so the store can be replaced.

**Why:**
- We always search inside one repository. Measured on the dev laptop with made-up 768-number vectors, one search at a time and no vector index: about 8 ms for 10,000 pieces of code, about 37 ms for 50,000. Checking every piece also means nothing is missed.
- Code, index and access rights are in one database: saved together, deleted together, backed up together.
- No extra service to run or pay for.

**Consequences:**
- Qdrant is stronger with tens of millions of pieces, heavy traffic, built-in BM25 keyword ranking and compression. We build the keyword part ourselves.
- Qdrant itself was not measured, and neither were many searches at once.
- Look at Qdrant again when searches stay above about 200 ms, the index slows down the main database, or we need to search across many repositories at once. Moving means a new store module and building the index again from the code.
