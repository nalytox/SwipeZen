"""Qwen3-8B en la GPU gratis de Colab."""

MODEL = "Qwen/Qwen3-8B"
NO_GPU = "No hay GPU. En Colab: Entorno de ejecución, Cambiar tipo, GPU T4."


def load_qwen(max_new_tokens=1500):
    # Se importan aquí para que los tests corran sin torch.
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig, set_seed

    if not torch.cuda.is_available():
        raise RuntimeError(NO_GPU)

    tokenizer = AutoTokenizer.from_pretrained(MODEL, padding_side="left")
    # En media precisión los pesos ya ocupan unos 16 GB, toda la T4. En 4 bits caben con holgura.
    # La T4 no calcula en bfloat16: por eso float16.
    model = AutoModelForCausalLM.from_pretrained(
        MODEL,
        device_map={"": 0},
        dtype=torch.float16,
        quantization_config=BitsAndBytesConfig(
            load_in_4bit=True,
            bnb_4bit_quant_type="nf4",
            bnb_4bit_use_double_quant=True,
            bnb_4bit_compute_dtype=torch.float16,
        ),
    )

    def generate(conversations, seed):
        set_seed(seed % 2**32)
        prompts = [
            tokenizer.apply_chat_template(
                messages, tokenize=False, add_generation_prompt=True, enable_thinking=False
            )
            for messages in conversations
        ]
        inputs = tokenizer(prompts, return_tensors="pt", padding=True).to(model.device)
        with torch.inference_mode():
            output = model.generate(
                **inputs,
                max_new_tokens=max_new_tokens,
                do_sample=True,
                temperature=0.7,
                top_p=0.8,
                top_k=20,
            )
        return tokenizer.batch_decode(
            output[:, inputs["input_ids"].shape[1] :], skip_special_tokens=True
        )

    return generate
