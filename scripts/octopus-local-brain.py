"""Consume one authorized private Octopus inference job; never log content."""
import json, os, sys, urllib.request, subprocess
BASE="https://octopus-engine-app.benoitlubert.workers.dev/execution-queue"
def post(path, body):
    token=os.environ["EXECUTION_QUEUE_RUNNER_TOKEN"]
    req=urllib.request.Request(BASE+path,data=json.dumps(body).encode(),headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"},method="POST")
    with urllib.request.urlopen(req,timeout=30) as response:
        return json.load(response)
def main():
    job=post("/claim",{"capabilities":["text.generate"]})
    if job.get("state")=="empty":
        print("No private inference job.")
        return
    receipt={"id":job["id"],"lease":job["lease"]}
    try:
        completed=subprocess.run([sys.executable,"scripts/local_brain.py",sys.argv[1]],input=json.dumps({"instruction":job["input"]}),text=True,capture_output=True,timeout=180,check=True)
        data=json.loads(completed.stdout)
        output=data["output"]
        if not isinstance(output,str) or not output.strip() or len(output)>8000 or data.get("finish_reason")!="stop":
            raise ValueError("Invalid completion")
    except Exception:
        post("/complete",{**receipt,"failed":True})
        raise SystemExit("Private inference failed.")
    post("/complete",{**receipt,"result":output})
    print("Private inference completed.")
if __name__=="__main__":
    try: main()
    except Exception: raise SystemExit("Private queue transport failed.")
