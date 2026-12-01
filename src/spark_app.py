"""Interactive academic application; requires PySpark and Java. No fallback."""
import argparse, json
from pathlib import Path
from build import spark_index
from retrieval import read_documents, build_model, search, positional_index

def main():
    p=argparse.ArgumentParser(); p.add_argument('--dataset',type=Path); p.add_argument('--query',action='append'); args=p.parse_args()
    folder=args.dataset or Path(input('Text document folder: ').strip().strip('"'))
    docs=read_documents(folder)
    if not docs: raise SystemExit('No .txt documents found.')
    index=spark_index(docs)
    assert index==positional_index(docs)
    model=build_model(docs,index)
    print('PySpark positional index constructed:',len(docs),'documents')
    for key in ('index','tf','weightedTf','df','idf','tfidf','lengths','normalized'):
        print('\n'+key.upper(),json.dumps(model[key],ensure_ascii=False))
    def run(q):
        try: print(json.dumps(search(model,q),indent=2,ensure_ascii=False))
        except ValueError as e: print(e)
    if args.query:
        for q in args.query: run(q)
    else:
        while True:
            try: q=input('\nQuery (term / phrase / AND / AND NOT; blank to exit): ').strip()
            except EOFError: break
            if not q: break
            run(q)
if __name__=='__main__': main()
