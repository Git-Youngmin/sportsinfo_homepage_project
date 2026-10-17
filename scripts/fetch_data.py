"""데이터를 받아 public/data/*.json 으로 저장하는 스크립트 (초안).

아직 데이터 출처와 약관을 확인하지 못해 수집 부분은 비어 있다.
출처가 정해지면 아래 TODO 부분을 채운다.
"""

import json
from datetime import date
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "public" / "data"


def write_json(name: str, payload: dict) -> None:
    path = DATA_DIR / name
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def update_meta(sample: bool) -> None:
    write_json("meta.json", {"updated": date.today().isoformat(), "sample": sample})


def main() -> None:
    # TODO: 출처 확인 후 players / pitch-ranking / power-ranking 수집 구현
    raise NotImplementedError("데이터 출처가 아직 정해지지 않았습니다.")


if __name__ == "__main__":
    main()
