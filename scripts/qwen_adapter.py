"""Independent Octopus contract adapter; no domain-specific behavior or core changes."""
import os, json, hmac, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CAPABILITIES = ("text.generate", "copy.generate", "json.generate", "dialogue.generate")
ADAPTER_ID = "qwen3-4b-local"
MAX_BODY = 32768
MAX_PROMPT = 6000
MAX_TOKENS = 256

class Adapter:
    def __init__(self, infer):
        self.infer = infer
        self.lock = threading.Lock()

    def execute(self, payload):
        if not isinstance(payload, dict) or payload.get("contract") != "octopus-adapter-execution-v1" or payload.get("adapterId") != ADAPTER_ID:
            raise ValueError("Invalid adapter contract")
        mission = payload.get("mission")
        if not isinstance(mission, dict):
            raise ValueError("Invalid mission")
        operation = mission.get("operationId")
        caps = mission.get("requiredCapabilities")
        prompt = mission.get("prompt")
        if not isinstance(operation, str) or not 1 <= len(operation) <= 128:
            raise ValueError("Invalid operation ID")
        if not isinstance(caps, list) or not caps or not all(isinstance(c, str) and c in CAPABILITIES for c in caps):
            raise ValueError("Unsupported capabilities")
        if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > MAX_PROMPT:
            raise ValueError("Invalid prompt")
        if any(t in prompt for t in ("<|im_start|>", "<|im_end|>", "<think>", "</think>")):
            raise ValueError("Reserved delimiter")
        schema = None
        if "json.generate" in caps:
            # Generic bounded JSON envelope; arbitrary caller grammars are not compiled.
            schema = {"type":"object","properties":{"text":{"type":"string"}},"required":["text"],"additionalProperties":False}
        if not self.lock.acquire(blocking=False):
            return 429, {"operationId":operation,"status":"failed","summary":"Inference busy","output":{}}
        try:
            result = self.infer(prompt, schema, MAX_TOKENS)
            value = result.get("output")
            if result.get("finish_reason") != "stop":
                raise ValueError("Incomplete inference")
            if schema is not None:
                if not isinstance(value, dict) or set(value) != {"text"}:
                    raise ValueError("Invalid structured response")
                value = value["text"]
            if not isinstance(value, str) or not value.strip() or len(value) > 4000:
                raise ValueError("Invalid output")
            return 200, {"operationId":operation,"status":"completed","summary":"Local inference completed","output":{"text":value,"model":ADAPTER_ID,"usage":result.get("usage"),"seconds":result.get("seconds")}}
        except Exception:
            return 503, {"operationId":operation,"status":"failed","summary":"Local inference unavailable","output":{}}
        finally:
            self.lock.release()

def handler_for(adapter, token):
    if not token:
        raise ValueError("Private adapter token required")
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass
        def reply(self, status, payload):
            data = json.dumps(payload, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header("Content-Type","application/json")
            self.send_header("Cache-Control","no-store")
            self.send_header("Content-Length",str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        def authorized(self):
            return hmac.compare_digest(self.headers.get("Authorization",""),"Bearer "+token)
        def do_GET(self):
            if not self.authorized():
                return self.reply(401,{"status":"unauthorized"})
            if self.path != "/health":
                return self.reply(404,{"status":"not-found"})
            self.reply(200,{"status":"available","id":ADAPTER_ID,"capabilities":CAPABILITIES,"busy":adapter.lock.locked()})
        def do_POST(self):
            if not self.authorized():
                return self.reply(401,{"status":"unauthorized"})
            if self.path != "/execute":
                return self.reply(404,{"status":"not-found"})
            try:
                n = int(self.headers.get("Content-Length","0"))
                if not 0 < n <= MAX_BODY:
                    return self.reply(413,{"status":"failed","summary":"Invalid body size"})
                self.connection.settimeout(10)
                payload = json.loads(self.rfile.read(n))
                status, result = adapter.execute(payload)
            except (ValueError, OSError):
                return self.reply(400,{"status":"failed","summary":"Invalid request"})
            self.reply(status,result)
    return Handler

def main():
    from llama_cpp import Llama
    from local_brain import infer
    token = os.environ.get("QWEN_ADAPTER_TOKEN","")
    if not token:
        raise SystemExit("Private adapter token required")
    model = Llama(model_path=os.environ["LOCAL_BRAIN_MODEL"],n_ctx=4096,n_threads=4,n_gpu_layers=0,verbose=False)
    adapter = Adapter(lambda prompt,schema,limit: infer(model,prompt,schema,limit))
    # Local-only until an authenticated private transport is provided.
    ThreadingHTTPServer(("127.0.0.1",int(os.environ.get("QWEN_ADAPTER_PORT","8094"))),handler_for(adapter,token)).serve_forever()

if __name__ == "__main__":
    main()
