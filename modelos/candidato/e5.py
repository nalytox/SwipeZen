"""multilingual-e5-small, tal como viene."""

MODEL = "intfloat/multilingual-e5-small"
# Fija, para que la nota se pueda repetir aunque publiquen otra.
REVISION = "614241f622f53c4eeff9890bdc4f31cfecc418b3"

# La ficha del modelo exige uno de los dos en cada texto. Sin ellos rinde peor.
QUERY = "query: "
PASSAGE = "passage: "


def load_e5():
    # Se importa aquí para que los tests corran sin torch.
    from sentence_transformers import SentenceTransformer

    return SentenceTransformer(MODEL, revision=REVISION)


def encoder(model):
    """Función que pasa una lista de textos a vectores de largo 1: su producto es el coseno."""

    def encode(texts, prefix):
        return model.encode([prefix + text for text in texts], normalize_embeddings=True)

    return encode
