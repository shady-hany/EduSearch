# EduSearch

Information Storage & Retrieval | Fall 2026 | Domain 03: Education

EduSearch is a positional information retrieval application. The local PySpark pipeline builds the positional index from text files; Python computes term statistics, TF-IDF, normalized vectors and ranked query results. The browser interface independently calculates the same retrieval model in JavaScript. GitHub Pages hosts only the static interface, not a running Spark backend.

## Quick start (Windows)

Extract the entire project. With Python, Java 17 and PySpark 4.0.1 installed, double-click:

- `Start_CMD.bat` for interactive queries, tables, and actual Spark indexing.
- `Start_GUI.bat` for the local website at http://127.0.0.1:8000/ (leave the server window open).

The website opens the sample Education collection on first use. Imported collections are kept in the browser. Use Documents to clear the active collection and load the sample set again if needed. No network access is necessary for either local application after dependencies are installed.

### Setup on another computer

Install Python 3.11 (recommended for a fresh environment), Java 17 and Node.js 22 (Node is only needed for tests). In Windows CMD, from the project root:

```cmd
py -3.11 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
Start_CMD.bat
```

If Python and PySpark are already installed and working, skip installation. Java must be on PATH or JAVA_HOME. The launcher uses an available Temurin Java 17 installation when found and selects a Python environment with PySpark. On macOS/Linux use the corresponding virtual environment and the Python commands below.

## Interactive CMD

Enter queries directly at `EduSearch>`:

- `learning`
- `online learning`
- `student assessment`
- `online learning AND student assessment`
- `online learning AND NOT student assessment`

Operators are uppercase. Lowercase `and` is an ordinary word, not an operator. One binary operator per query is supported. Other operators: OR, NOT, XOR, XNOR, NAND, NOR.

| Command | Action |
| --- | --- |
| `:docs` | Documents and token counts |
| `:index` or `:index learning` | All postings or one term |
| `:tf`, `:wtf`, `:idf` | TF, weighted TF, DF and IDF |
| `:tfidf`, `:lengths`, `:norm` | Vector matrices and lengths |
| `:tables` | All calculation tables |
| `:load demo_other` | Rebuild using Spark on the energy collection |
| `:load dataset` | Return to the Education collection |
| `:help`, `:exit` | Help and exit |

### Direct execution and exports

Use the Python interpreter that has PySpark installed (activate the virtual environment first if applicable).

```sh
python src/build.py --engine spark
python src/spark_app.py --dataset demo_other --query "wind"
python EduSearch_CMD.py --dataset dataset
python -m unittest discover -s tests -v
node --test tests/*.test.mjs
```

The default build uses Spark SQL expressions to create a DataFrame from tokenized documents, then `posexplode`, `groupBy`, `collect_list` and `sort_array` to build the 1-based positional index. It checks agreement with the independent Python index before exporting the model and all calculation tables. `--engine python` is an independent reference option only; it is not a replacement for the required Spark execution.

## GitHub Pages

Place the contents of the project in the repository root, including `index.html`, `.nojekyll`, `app.mjs`, `styles.css`, `src/`, `data/` and `outputs/`. Commit and push to the existing deployment branch. In Settings > Pages, choose Deploy from a branch, select that branch and `/ (root)`, and save. Open the URL GitHub displays. All website paths are relative so a repository subpath works. Use an HTTP server rather than opening `index.html` as a file.

## Structure

| Path | Purpose |
| --- | --- |
| `Start_CMD.bat`, `EduSearch_CMD.py` | Interactive Spark demonstration |
| `Start_GUI.bat`, `index.html`, `app.mjs`, `styles.css`, `favicon.svg` | Browser workspace |
| `src/build.py`, `src/spark_app.py`, `src/retrieval.py` | Academic Spark and Python retrieval pipeline |
| `src/*.mjs` | Browser indexer, retrieval, spelling suggestions and verification |
| `dataset/` | Ten assigned Education documents |
| `demo_other/` | Three alternative Energy documents |
| `data/model.json`, `outputs/` | Saved Spark model and CSV/JSON results |
| `tests/` | Reference data and automated tests |
| `.github/workflows/verify.yml` | CI configuration for Spark and both test suites |

## Retrieval method

TF is the count of occurrences. Weighted TF is 1 + log10(TF) for positive TF, otherwise 0. DF counts documents containing a term; IDF is log10(N/DF). TF-IDF is weighted TF multiplied by IDF. L2 normalization divides each vector by its Euclidean length (zero vectors remain zero). Phrase and Boolean rules filter candidates before cosine scoring. Cosine similarity is the dot product of the normalized query and document vectors. Scores are sorted descending, with numeric document ID breaking ties.

The original collection contains 10 documents, 73 tokens and 28 distinct terms. The supplied Spark-generated model matches the independent reference calculations. The alternative energy collection contains 3 documents and 10 terms; `wind` matches d3 at position 1 with score 0.5774. The browser also offers optional spelling suggestions and independent validation.

Reference: Information Storage & Retrieval — Project Requirements & Expected Outputs, Fall 2026, Education domain.
