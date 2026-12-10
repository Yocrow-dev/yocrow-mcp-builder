package main

import (
	"context"
	"log"
	"net/http"
	"os"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func newServer() *mcp.Server {
	server := mcp.NewServer(&mcp.Implementation{Name: "saas-mcp-server", Version: "0.1.0"}, nil)
	registerTools(server)
	return server
}

func main() {
	if os.Getenv("MCP_TRANSPORT") != "http" {
		if err := newServer().Run(context.Background(), &mcp.StdioTransport{}); err != nil {
			log.Fatal(err)
		}
		return
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	handler := mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return newServer() }, &mcp.StreamableHTTPOptions{Stateless: true})
	mux := http.NewServeMux()
	if oauthIssuer == "" {
		mux.Handle("/mcp", handler)
	} else if err := withOAuth(context.Background(), mux, handler); err != nil {
		log.Fatal(err)
	}
	log.Fatal(http.ListenAndServe("127.0.0.1:"+port, mux))
}
