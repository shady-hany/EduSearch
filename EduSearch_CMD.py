"""EduSearch terminal UI. Reuses the project's Spark index and retrieval code."""
import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / 'src'))
from build import spark_index
from retrieval import read_documents, positional_index, build_model, search, tokenize


def table(headers, rows):
    rows = [tuple(str(v) for v in row) for row in rows]
    headers = tuple(str(h) for h in headers)
    widths = [max([len(h)] + [len(r[i]) for r in rows]) for i, h in enumerate(headers)]
    def line(row):
        return ' | '.join(v.ljust(w) for v, w in zip(row, widths))
    print(line(headers))
    print('-+-'.join('-' * w for w in widths))
    for row in rows:
        print(line(row))


def load_dataset(folder):
    folder = Path(folder).expanduser()
    if not folder.is_absolute():
        folder = ROOT / folder
    folder = folder.resolve()
    docs = read_documents(folder)
    if not docs:
        raise ValueError('No .txt documents found in ' + str(folder))
    print('\nBuilding the positional index with Apache Spark...', flush=True)
    index = spark_index(docs)
    if index != positional_index(docs):
        raise RuntimeError('Spark index does not match the independent Python reference.')
    model = build_model(docs, index)
    model['engine'] = 'spark'
    print('\nSPARK INDEX: OK (matches independent Python reference)')
    print('Dataset:', folder)
    print(f"Documents: {len(docs)} | Unique terms: {len(index)} | Tokens: {sum(d['wordCount'] for d in model['documents'])}")
    return model


def show_query(model, query):
    try:
        result = search(model, query)
    except ValueError as exc:
        print('Invalid query:', exc)
        return
    print(f"\nQuery: {result['query']} | Mode: {result['mode']}")
    print(f"Matches: {len(result['results'])} / {len(model['documents'])} | Query vector length: {result['queryLength']:.6f}")
    if result['queryWeights']:
        print('\nQuery weights:')
        table(('Term', 'TF', 'Weighted TF', 'TF-IDF', 'Normalized'), (
            (w['term'], w['tf'], f"{w['weightedTf']:.4f}", f"{w['tfidf']:.4f}", f"{w['normalized']:.4f}")
            for w in result['queryWeights']))
    if not result['results']:
        print('\nNo matching documents.')
        return
    print('\nRanked results (highest cosine similarity first):')
    table(('Rank', 'Document', 'Similarity', 'Starting positions (by phrase)'), (
        (i, row['id'], f"{row['score']:.4f}", ' | '.join(', '.join(map(str, pos)) or '-' for pos in row['positions']))
        for i, row in enumerate(result['results'], 1)))
    docs = {d['id']: d['text'] for d in model['documents']}
    for row in result['results']:
        print(f"  {row['id']}: {' '.join(docs[row['id']].split())}")


def show_index(model, term=''):
    if term:
        tokens = tokenize(term)
        if len(tokens) != 1:
            print('Use :index or :index followed by one term.')
            return
        terms = tokens
    else:
        terms = model['terms']
    rows = [(t, d, ', '.join(map(str, pos))) for t in terms
            for d, pos in model['index'].get(t, {}).items()]
    if not rows:
        print('No postings found.')
        return
    print('\nPositional index (1-based token positions)')
    table(('Term', 'Document', 'Positions'), rows)


def show_matrix(model, key, title):
    ids = [d['id'] for d in model['documents']]
    print('\n' + title)
    for start in range(0, len(ids), 8):
        end = start + 8
        table(('Term', *ids[start:end]), (
            (t, *(str(v) if key == 'tf' else f'{v:.4f}' for v in model[key][t][start:end]))
            for t in model['terms']))


def show_dfidf(model):
    print('\nDocument frequency and inverse document frequency')
    table(('Term', 'DF', 'IDF'), ((t, model['df'][t], f"{model['idf'][t]:.4f}") for t in model['terms']))


def show_lengths(model):
    print('\nDocument vector lengths (L2 norm)')
    table(('Document', 'Length'), ((d['id'], f'{v:.6f}') for d, v in zip(model['documents'], model['lengths'])))


MATRICES = {
    ':tf': ('tf', 'Term frequency (TF)'),
    ':wtf': ('weightedTf', 'Weighted TF'),
    ':tfidf': ('tfidf', 'TF-IDF matrix'),
    ':norm': ('normalized', 'Normalized TF-IDF matrix'),
}


def help_menu():
    print('''
Type a query directly (operators must be UPPERCASE):
  learning
  online learning
  learning AND student
  online learning AND NOT student assessment
  Also supported: OR, NOT, XOR, XNOR, NAND, NOR

Commands:
  :docs              List documents and token counts
  :index             Show the entire positional index
  :index learning    Show postings for one term
  :tf / :wtf         Raw TF / weighted TF matrix
  :idf               DF and IDF table
  :tfidf             TF-IDF matrix
  :lengths           Document vector lengths
  :norm              Normalized TF-IDF matrix
  :tables            Show all index and calculation tables
  :load demo_other   Build a fresh Spark index for another folder
  :help              Show this menu
  :exit              Close the application
''')


def interactive(model):
    help_menu()
    while True:
        try:
            q = input('\nEduSearch> ').strip()
        except (EOFError, KeyboardInterrupt):
            print('\nGoodbye.')
            break
        if not q:
            continue
        cmd, _, arg = q.partition(' ')
        cmd = cmd.lower()
        if cmd in (':exit', ':quit'):
            break
        elif cmd == ':help':
            help_menu()
        elif cmd == ':docs':
            table(('Document', 'Tokens', 'Text'), ((d['id'], d['wordCount'], ' '.join(d['text'].split())) for d in model['documents']))
        elif cmd == ':index':
            show_index(model, arg.strip())
        elif cmd in MATRICES:
            show_matrix(model, *MATRICES[cmd])
        elif cmd == ':idf':
            show_dfidf(model)
        elif cmd == ':lengths':
            show_lengths(model)
        elif cmd == ':tables':
            show_index(model)
            show_matrix(model, *MATRICES[':tf'])
            show_matrix(model, *MATRICES[':wtf'])
            show_dfidf(model)
            show_matrix(model, *MATRICES[':tfidf'])
            show_lengths(model)
            show_matrix(model, *MATRICES[':norm'])
        elif cmd == ':load':
            if not arg.strip():
                print('Usage: :load folder_path')
                continue
            try:
                model = load_dataset(arg.strip().strip('"'))
            except Exception as exc:
                print(f'Load failed: {exc}\nPrevious dataset retained.')
        elif q.startswith(':'):
            print('Unknown command. Type :help.')
        else:
            show_query(model, q)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dataset', default='dataset', help='Folder containing .txt documents')
    parser.add_argument('--query', action='append', help='Run a query and exit; repeat for multiple queries')
    args = parser.parse_args()
    print('=' * 58)
    print('EduSearch | Information Retrieval | Spark + Python CMD')
    print('=' * 58)
    try:
        model = load_dataset(args.dataset)
    except Exception as exc:
        print(f'\nStartup failed: {exc}', file=sys.stderr)
        print('Check Java, PySpark, the dataset and src/build.py.', file=sys.stderr)
        return 1
    if args.query:
        for q in args.query:
            show_query(model, q)
    else:
        interactive(model)
    return 0


if __name__ == '__main__':
    sys.exit(main())
