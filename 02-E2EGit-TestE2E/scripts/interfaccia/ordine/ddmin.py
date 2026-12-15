"""Implementazione canonica di Delta Debugging (`ddmin`) per minimizzazione di sequenze.

Riferimenti:
- A. Zeller, R. Hildebrandt, "Simplifying and Isolating Failure-Inducing Input",
  IEEE Transactions on Software Engineering, 28(2), 2002.
- A. Zeller, *The Debugging Book* (https://www.debuggingbook.org/html/DeltaDebugger.html).
- Adattato alla minimizzazione di prefissi di test Order-Dependent (Polluter -> Victim
  e State-Setter -> Brittle) come in iDFlakies / iFixFlakies.
"""
from typing import Callable, List, Sequence, TypeVar

T = TypeVar("T")

PASS = "PASS"
FAIL = "FAIL"
UNRESOLVED = "UNRESOLVED"


def _split_chunks(items: Sequence[T], n: int) -> List[List[T]]:
    """Divide `items` in esattamente `n` sottoliste bilanciate senza perdere elementi."""
    length = len(items)
    return [list(items[(i * length) // n : ((i + 1) * length) // n]) for i in range(n)]


def ddmin(
    test_fn: Callable[[List[T]], str],
    items: Sequence[T],
    *,
    verify_initial: bool = True,
    use_cache: bool = True,
) -> List[T]:
    """Riduce `items` a un sottoinsieme 1-minimale per cui `test_fn(subset) == FAIL`.

    Convenzione (come Zeller 2002):
    - `test_fn(subset)` deve restituire:
      * `FAIL`       se il comportamento target è riprodotto (es. il Victim fallisce,
                     oppure il Brittle passa quando cerchiamo lo State-Setter);
      * `PASS`       se il comportamento target NON si verifica;
      * `UNRESOLVED` se l'esecuzione è inconcludente/errore infrastrutturale.
    - La lista restituita è garantita 1-minimale: rimuovere qualsiasi singolo elemento
      non produce più `FAIL` (a parità di determinismo dell'oracolo).
    """
    current: List[T] = list(items)
    if not current:
        return current

    cache: dict[tuple, str] = {}

    def evaluate(seq: List[T]) -> str:
        if not use_cache:
            return test_fn(seq)
        key = tuple(seq)
        if key not in cache:
            cache[key] = test_fn(seq)
        return cache[key]

    if verify_initial:
        if evaluate(current) != FAIL:
            raise ValueError("L'input iniziale non riproduce la condizione target (FAIL).")

    n = 2
    while len(current) >= 2:
        subsets = _split_chunks(current, n)
        reduced = False

        # 1. Prova prima i singoli sottoinsiemi (riduzione rapida)
        for subset in subsets:
            if subset and evaluate(subset) == FAIL:
                current = subset
                n = 2
                reduced = True
                break

        if reduced:
            continue

        # 2. Altrimenti prova i complementi (rimozione di un blocco alla volta)
        if n > 2:
            for i in range(n):
                complement = [x for j, chunk in enumerate(subsets) if j != i for x in chunk]
                if complement and evaluate(complement) == FAIL:
                    current = complement
                    n = max(n - 1, 2)
                    reduced = True
                    break

        if not reduced:
            if n >= len(current):
                break
            n = min(n * 2, len(current))

    return current

