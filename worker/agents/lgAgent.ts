import { MessagesAnnotation, StateGraph, START, END } from "@langchain/langgraph";
// hello world de LangGraph
const mockLlm = (state: typeof MessagesAnnotation.State) => {
  void state; // mark as used to satisfy noUnusedParameters
  return { messages: [{ role: "ai", content: "hello world" }] };
};

const graph = new StateGraph(MessagesAnnotation)
  .addNode("mock_llm", mockLlm)
  .addEdge(START, "mock_llm")
  .addEdge("mock_llm", END)
  .compile();

await graph.invoke({ messages: [{ role: "user", content: "hi!" }] });