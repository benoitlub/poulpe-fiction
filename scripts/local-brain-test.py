import json
import sys
import time
import resource
from llama_cpp import Llama, LlamaGrammar

def main():
    start = time.monotonic()
    llm = Llama(model_path=sys.argv[1], n_ctx=2048, n_threads=4, n_gpu_layers=0, verbose=False)
    prompt = "Retourne un objet JSON avec scene égale à rotas et missing contenant uniquement north. /no_think"
    schema = {"type":"object","properties":{"scene":{"type":"string"},"missing":{"type":"array","items":{"type":"string"}}},"required":["scene","missing"],"additionalProperties":False}
    chat = "<|im_start|>system\nRéponds uniquement en JSON.<|im_end|>\n<|im_start|>user\n" + prompt + "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"
    result = llm.create_completion(prompt=chat, grammar=LlamaGrammar.from_json_schema(json.dumps(schema)), temperature=0, max_tokens=256, stop=["<|im_end|>"])
    raw = result["choices"][0]["text"]
    try:
        valid = json.loads(raw) == {"scene":"rotas","missing":["north"]}
    except (ValueError, TypeError):
        valid = False
    report = {"model":"Qwen3-4B-Q4_K_M","valid":valid,"output":raw,"seconds":time.monotonic()-start,"peak_rss_kib":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,"usage":result.get("usage")}
    with open("local-brain-report.json","w") as f:
        json.dump(report,f,ensure_ascii=False,indent=2)
    print(json.dumps(report,ensure_ascii=False))
    return 0 if valid else 1

if __name__ == "__main__":
    sys.exit(main())
