"""Uji coba alur intent + RAG + DB + Gemini langsung di terminal.

Jalankan: python -m scripts.test_chat_cli
"""
from services.chat_service import ChatService
from services.gemini_utils import AIServiceError


def main() -> None:
    service = ChatService()
    print("=== Campose AI Service CLI Test (ketik 'exit' untuk keluar) ===")
    history = []

    while True:
        user_input = input("\nKamu: ").strip()
        if not user_input or user_input.lower() in ("exit", "quit"):
            break

        try:
            res = service.handle_message(message=user_input, history=history)
        except AIServiceError as exc:
            print(f"[{exc.code}] {exc.message}")
            continue

        print(f"Bot ({res['intent']} | conf={res['confidence']} | {res['latencyMs']}ms):")
        print(res["reply"])
        print(f"[Sources: {', '.join(res['sources']) or '-'}]")

        history.append({"role": "user", "content": user_input})
        history.append({"role": "assistant", "content": res["reply"]})


if __name__ == "__main__":
    main()
