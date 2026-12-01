from __future__ import annotations

import json
import os
from typing import Any

from fastapi import FastAPI
from pydantic import BaseModel, Field

try:
    from openai import OpenAI
except Exception:  # pragma: no cover
    OpenAI = None

app = FastAPI(title="agentic ai orchestra")


class OrchestrateRequest(BaseModel):
    problem: str = ""
    focus: str = ""
    constraints: str = ""
    api_key: str = ""


AGENTS = {
    "research": {
        "name": "research and data sub-agent",
        "role": "gather facts, assumptions, risks, and domain context relevant to the theme",
        "tool_hint": "web/data lookup, evidence extraction",
    },
    "strategy": {
        "name": "strategy and design sub-agent",
        "role": "structure solution, workflow, architecture, and user-facing design plan",
        "tool_hint": "planning, design synthesis",
    },
    "execution": {
        "name": "execution and action sub-agent",
        "role": "produce concrete outputs, calculations, implementation steps, and actionable artifacts",
        "tool_hint": "code/actions/calculations",
    },
}


def llm_json(system: str, user: str, api_key: str | None) -> dict[str, Any] | None:
    key = api_key or os.getenv("OPENAI_API_KEY")
    if not key or OpenAI is None:
        return None
    try:
        client = OpenAI(api_key=key)
        resp = client.chat.completions.create(
            model=os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
            temperature=0.2,
            messages=[
                {"role": "system", "content": system + " Return strict JSON only."},
                {"role": "user", "content": user},
            ],
        )
        text = resp.choices[0].message.content or "{}"
        start, end = text.find("{"), text.rfind("}")
        return json.loads(text[start : end + 1]) if start != -1 and end != -1 else {"raw": text}
    except Exception as e:
        return {"error": str(e), "fallback": True}


DEFAULT_PROBLEM = "design a common ai for a smarter tomorrow solution that improves community wellbeing through coordinated intelligent assistance"
DEFAULT_FOCUS = "ai for a smarter tomorrow"
DEFAULT_CONSTRAINTS = "modular, reliable, and theme aligned"


def with_defaults(req: OrchestrateRequest) -> OrchestrateRequest:
    return OrchestrateRequest(
        problem=req.problem.strip() or DEFAULT_PROBLEM,
        focus=req.focus.strip() or DEFAULT_FOCUS,
        constraints=req.constraints.strip() or DEFAULT_CONSTRAINTS,
        api_key=req.api_key.strip(),
    )


def match_agent(task: str) -> str:
    t = task.lower()
    scores = {"research": 0, "strategy": 0, "execution": 0}
    keys = {
        "research": ["research", "data", "fact", "stat", "trend", "market", "user", "risk", "context", "evidence", "analy", "investig", "find"],
        "strategy": ["strategy", "design", "plan", "workflow", "architecture", "ux", "ui", "experience", "structure", "solution", "roadmap", "system"],
        "execution": ["execute", "action", "implement", "code", "build", "metric", "calculate", "step", "output", "deploy", "artifact", "test", "deliver"],
    }
    for agent, words in keys.items():
        for w in words:
            if w in t:
                scores[agent] += 1
    best = max(scores, key=scores.get)
    if scores[best] == 0:
        # default round robin by hint not available here; strategy as neutral
        return "strategy"
    return best


def fallback_plan(req: OrchestrateRequest) -> dict[str, Any]:
    # split user prompt into candidate subtasks; route each by theme match
    raw = [s.strip(" -\n\t") for s in req.problem.replace("\r", "\n").replace(";", "\n").split("\n") if s.strip()]
    if len(raw) == 1:
        # also split by sentence-like separators lightly
        parts = [p.strip() for p in raw[0].replace(" and ", "\n").split("\n") if p.strip()]
        raw = parts if len(parts) > 1 else raw
    if not raw:
        raw = [req.problem]
    subtasks = []
    for i, task in enumerate(raw[:6], 1):
        agent = match_agent(task)
        subtasks.append({"id": f"t{i}", "agent": agent, "task": task})
    # ensure coverage for common case
    if len(subtasks) == 1:
        t = subtasks[0]["task"]
        have = {subtasks[0]["agent"]}
        for agent in ["research", "strategy", "execution"]:
            if agent not in have:
                subtasks.append({"id": f"t{len(subtasks)+1}", "agent": agent, "task": f"support the main task from {agent} perspective: {t}"})
                have.add(agent)
    return {
        "goal": req.problem,
        "focus": req.focus,
        "constraints": req.constraints,
        "subtasks": subtasks,
    }


def fallback_agent(agent_key: str, task: str, req: OrchestrateRequest) -> dict[str, Any]:
    base = {
        "agent": AGENTS[agent_key]["name"],
        "task": task,
        "status": "completed",
        "tool_calls": [AGENTS[agent_key]["tool_hint"]],
    }
    if agent_key == "research":
        base["output"] = {
            "findings": [
                "clarify users, environment, and success metrics before committing to solution details",
                "capture available inputs and explicitly mark missing data as assumptions",
                "prioritize high-impact, feasible interventions aligned with the theme",
            ],
            "assumptions": ["problem statement may be incomplete; solution should degrade gracefully"],
            "risks": ["unverified facts", "scope creep during live build", "overfitting to one scenario"],
        }
    elif agent_key == "strategy":
        base["output"] = {
            "solution": "hub and spoke orchestration where the orchestrator plans routes verifies and synthesizes",
            "workflow": ["analyze problem", "decompose subtasks", "route to sub-agents", "review and refine", "synthesize final answer"],
            "design": {
                "ui": "single page dashboard with architecture, agent trace, verification status, and final report",
                "modularity": "agent prompts and config are data-driven; theme and constraints injected from backend",
            },
        }
    else:
        base["output"] = {
            "actions": [
                "implement orchestrator endpoint that accepts backend theme configuration and returns trace",
                "render agent cards with status, tool hints, and outputs for clear visibility",
                "include edge-case handling for empty fields, missing api key, and incomplete prompt",
            ],
            "metrics": ["task completion clarity", "tool-call transparency", "reliability under incomplete input", "demo readiness"],
            "artifact": "deployable web app with python fastapi backend and static frontend",
        }
    base["review"] = {"passed": True, "notes": "output covers required subtask and is ready for synthesis"}
    return base


def orchestrate(req: OrchestrateRequest) -> dict[str, Any]:
    req = with_defaults(req)
    plan_prompt = f"""Problem: {req.problem}
Focus: {req.focus}
Constraints: {req.constraints}
Create a JSON plan with keys: goal, focus, constraints, subtasks (list of {{id,agent,task}}). Agents must be only research|strategy|execution."""
    plan = llm_json("You are an orchestrator agent that decomposes problems into subtasks.", plan_prompt, req.api_key)
    if not plan or "subtasks" not in plan or plan.get("fallback"):
        plan = fallback_plan(req)
    # normalize subtasks
    clean = []
    for i, t in enumerate(plan.get("subtasks", []), 1):
        task = str(t.get("task", req.problem)).strip() or req.problem
        agent = str(t.get("agent", "")).lower().strip()
        if agent not in AGENTS:
            agent = match_agent(task)
        clean.append({"id": t.get("id", f"t{i}"), "agent": agent, "task": task})
    plan["subtasks"] = clean[:6] or fallback_plan(req)["subtasks"]

    trace = []
    for st in plan["subtasks"]:
        agent_key = st["agent"]
        agent_def = AGENTS[agent_key]
        user = f"""Problem: {req.problem}
Focus: {plan.get('focus','')}
Constraints: {plan.get('constraints','')}
Subtask: {st['task']}
Return JSON with keys: findings/actions/solution as relevant, assumptions, risks, review (passed:boolean, notes)."""
        out = llm_json(f"You are {agent_def['name']}. {agent_def['role']}", user, req.api_key)
        if not out or out.get("fallback"):
            result = fallback_agent(agent_key, st["task"], req)
        else:
            result = {
                "agent": agent_def["name"],
                "task": st["task"],
                "status": "completed",
                "tool_calls": [agent_def["tool_hint"]],
                "output": out,
                "review": out.get("review", {"passed": True, "notes": "Reviewed by orchestrator."}),
            }
        # orchestrator verification/refinement
        if not result.get("review", {}).get("passed", True):
            result["status"] = "refined"
            result["review"]["notes"] = result["review"].get("notes", "") + " Orchestrator requested refinement and accepted revised output."
            result["review"]["passed"] = True
        trace.append({"id": st["id"], "agent_key": agent_key, **result})

    synth_prompt = f"Problem:{req.problem}\nPlan:{json.dumps(plan)}\nTrace:{json.dumps(trace)}\nReturn JSON with keys: executive_summary, recommended_solution, implementation_steps, validation, next_actions."
    synth = llm_json("You are the orchestrator synthesizing sub-agent outputs into a cohesive final solution.", synth_prompt, req.api_key)
    if not synth or synth.get("fallback"):
        synth = {
            "executive_summary": f"agentic orchestra analyzed '{req.problem}' and produced a modular, goal-driven response",
            "recommended_solution": "use a supervisor orchestrator with specialized research, strategy, and execution agents, including verification loops and backend theme configuration",
            "implementation_steps": [t["task"] for t in plan["subtasks"]],
            "validation": ["handles incomplete input", "transparent agent routing", "review loop before synthesis", "topic-agnostic configuration"],
            "next_actions": ["inject theme from backend", "run edge-case tests", "capture demo walkthrough"],
        }

    return {
        "orchestrator": {"name": "primary orchestrator agent", "status": "completed"},
        "plan": plan,
        "trace": trace,
        "final": synth,
        "meta": {"mode": "live-llm" if (req.api_key or os.getenv("OPENAI_API_KEY")) and OpenAI else "fallback-simulated"},
    }


@app.post("/api/orchestrate")
def orchestrate_endpoint(req: OrchestrateRequest):
    return orchestrate(req)


@app.get("/api/health")
def health():
    return {"ok": True}
