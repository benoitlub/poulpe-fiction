"""Local CPU inference tool. No network calls, execution of generated text or publication."""
import json
import sys
import time
from llama_cpp import Llama, LlamaGrammar

def infer(llm, instruction, schema=None, max_tokens=512):
    if not isinstance(instruction, str) or not instruction.strip() or len(instruction)>12000:
        raise ValueError("Invalid instruction")
    if any(token in instruction for token in ("<|im_start|>", "<|im_end|>", "<think>", "</think>")):
        raise ValueError("Reserved chat delimiter")
    chat = "<|im_start|>system\nRéponds à la demande sans inventer de faits. Ne prétends pas avoir exécuté des actions.<|im_end|>\n<|im_start|>user\n" + instruction + "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"
    options = {"temperature":0, "max_tokens":max_tokens, "stop":["<|im_end|>"]}
    if schema is not None:
        options["grammar"] = LlamaGrammar.from_json_schema(json.dumps(schema))
    start = time.monotonic()
    result = llm.create_completion(prompt=chat, **options)
    raw = result["choices"][0]["text"]
    return {"output":json.loads(raw) if schema is not None else raw.strip(),"usage":result.get("usage"),"seconds":time.monotonic()-start,"finish_reason":result["choices"][0].get("finish_reason")}

def main():
    request = json.loads(sys.stdin.read(65537))
    llm = Llama(model_path=sys.argv[1], n_ctx=4096, n_threads=4, n_gpu_layers=0, verbose=False)
    print(json.dumps(infer(llm,request["instruction"],request.get("schema")),ensure_ascii=False))

if __name__ == "__main__":
    main()
