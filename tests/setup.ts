// React 18 хочет знать, что находится в тестовой среде, иначе act(...) ругается.
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
